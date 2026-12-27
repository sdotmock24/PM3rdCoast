import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  BatchGetCommand,
  BatchWriteCommand,
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";
import type { Repo } from "./repo";
import type { Comment, Member, Project, Task, User } from "./types";

/*
 Single-table layout
 PK                SK                      item
 USER#uid          PROFILE                 profile (name, email)
 USER#uid          PROJECT#pid             link: projects a user belongs to
 PROJECT#pid       META                    project
 PROJECT#pid       MEMBER#uid              membership + role
 PROJECT#pid       TASK#tid                task   (GSI1PK ASSIGNEE#uid, GSI1SK DUE#date#tid)
 TASK#tid          COMMENT#iso#cid         comment
*/

type Item = Record<string, unknown>;

const strip = <T>(item: Item | undefined): T | null => {
  if (!item) return null;
  const { PK, SK, GSI1PK, GSI1SK, type, ...rest } = item;
  void PK, SK, GSI1PK, GSI1SK, type;
  return rest as T;
};

const chunk = <T>(xs: T[], n: number) =>
  Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

export class DynamoRepo implements Repo {
  private db: DynamoDBDocumentClient;

  constructor(
    private table: string,
    client = new DynamoDBClient({}),
  ) {
    this.db = DynamoDBDocumentClient.from(client, {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  private async query(pk: string, skPrefix: string): Promise<Item[]> {
    const out: Item[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const r = await this.db.send(
        new QueryCommand({
          TableName: this.table,
          KeyConditionExpression: "PK = :pk AND begins_with(SK, :sk)",
          ExpressionAttributeValues: { ":pk": pk, ":sk": skPrefix },
          ExclusiveStartKey: start,
        }),
      );
      out.push(...((r.Items as Item[]) ?? []));
      start = r.LastEvaluatedKey;
    } while (start);
    return out;
  }

  private async get(pk: string, sk: string): Promise<Item | undefined> {
    const r = await this.db.send(new GetCommand({ TableName: this.table, Key: { PK: pk, SK: sk } }));
    return r.Item as Item | undefined;
  }

  private async batchGet(keys: { PK: string; SK: string }[]): Promise<Item[]> {
    const out: Item[] = [];
    for (const part of chunk(keys, 100)) {
      let pending: { PK: string; SK: string }[] | undefined = part;
      for (let attempt = 0; pending && pending.length && attempt < 5; attempt++) {
        const r = await this.db.send(
          new BatchGetCommand({ RequestItems: { [this.table]: { Keys: pending } } }),
        );
        out.push(...((r.Responses?.[this.table] as Item[]) ?? []));
        pending = r.UnprocessedKeys?.[this.table]?.Keys as typeof pending;
        if (pending?.length) await new Promise((res) => setTimeout(res, 50 * 2 ** attempt));
      }
    }
    return out;
  }

  // ---- users ----

  async getProfile(userId: string) {
    return strip<User>(await this.get(`USER#${userId}`, "PROFILE"));
  }

  async putProfile(user: User) {
    await this.db.send(
      new PutCommand({ TableName: this.table, Item: { PK: `USER#${user.id}`, SK: "PROFILE", type: "profile", ...user } }),
    );
  }

  async getProfiles(userIds: string[]) {
    const items = await this.batchGet(userIds.map((id) => ({ PK: `USER#${id}`, SK: "PROFILE" })));
    return items.map((i) => strip<User>(i)!);
  }

  // ---- projects ----

  async listProjectIdsForUser(userId: string) {
    const items = await this.query(`USER#${userId}`, "PROJECT#");
    return items.map((i) => String(i.projectId));
  }

  async getProjects(projectIds: string[]) {
    const items = await this.batchGet(projectIds.map((id) => ({ PK: `PROJECT#${id}`, SK: "META" })));
    return items.map((i) => strip<Project>(i)!);
  }

  async createProject(project: Project, owner: Member) {
    await this.db.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName: this.table,
              Item: { PK: `PROJECT#${project.id}`, SK: "META", type: "project", ...project },
              ConditionExpression: "attribute_not_exists(PK)",
            },
          },
          {
            Put: {
              TableName: this.table,
              Item: { PK: `PROJECT#${project.id}`, SK: `MEMBER#${owner.userId}`, type: "member", ...owner },
            },
          },
          {
            Put: {
              TableName: this.table,
              Item: {
                PK: `USER#${owner.userId}`,
                SK: `PROJECT#${project.id}`,
                type: "userProject",
                projectId: project.id,
                role: owner.role,
              },
            },
          },
        ],
      }),
    );
  }

  // ---- members ----

  async getMember(projectId: string, userId: string) {
    return strip<Member>(await this.get(`PROJECT#${projectId}`, `MEMBER#${userId}`));
  }

  async listMembers(projectId: string) {
    return (await this.query(`PROJECT#${projectId}`, "MEMBER#")).map((i) => strip<Member>(i)!);
  }

  // ---- tasks ----

  async listTasks(projectId: string) {
    return (await this.query(`PROJECT#${projectId}`, "TASK#")).map((i) => strip<Task>(i)!);
  }

  async getTask(projectId: string, taskId: string) {
    return strip<Task>(await this.get(`PROJECT#${projectId}`, `TASK#${taskId}`));
  }

  async putTask(task: Task) {
    const gsi = task.assigneeId
      ? { GSI1PK: `ASSIGNEE#${task.assigneeId}`, GSI1SK: `DUE#${task.dueDate ?? "9999-12-31"}#${task.id}` }
      : {};
    await this.db.send(
      new PutCommand({
        TableName: this.table,
        Item: { PK: `PROJECT#${task.projectId}`, SK: `TASK#${task.id}`, type: "task", ...task, ...gsi },
      }),
    );
  }

  async deleteTask(projectId: string, taskId: string) {
    await this.db.send(
      new DeleteCommand({ TableName: this.table, Key: { PK: `PROJECT#${projectId}`, SK: `TASK#${taskId}` } }),
    );
    // Clean up the task's comments.
    const comments = await this.query(`TASK#${taskId}`, "COMMENT#");
    for (const part of chunk(comments, 25)) {
      await this.db.send(
        new BatchWriteCommand({
          RequestItems: {
            [this.table]: part.map((c) => ({ DeleteRequest: { Key: { PK: c.PK, SK: c.SK } } })),
          },
        }),
      );
    }
  }

  // ---- comments ----

  async listComments(taskId: string) {
    return (await this.query(`TASK#${taskId}`, "COMMENT#")).map((i) => strip<Comment>(i)!);
  }

  async putComment(c: Comment) {
    await this.db.send(
      new PutCommand({
        TableName: this.table,
        Item: { PK: `TASK#${c.taskId}`, SK: `COMMENT#${c.createdAt}#${c.id}`, type: "comment", ...c },
      }),
    );
  }
}
