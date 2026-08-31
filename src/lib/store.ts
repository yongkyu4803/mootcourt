import { promises as fs } from "node:fs";
import path from "node:path";
import { migrate, type CaseRecord } from "./types";

const ROOT = path.join(process.cwd(), ".cases");

function caseDir(id: string) {
  return path.join(ROOT, id);
}

/**
 * 사건마다 별도 작업 디렉토리를 준다. Agent SDK는 세션 파일을 cwd 기준으로
 * ~/.claude/projects/<encoded-cwd>/ 아래에 쌓으므로, 이렇게 나눠야 사건끼리 섞이지 않는다.
 */
export function workspaceDir(id: string) {
  return path.join(caseDir(id), "workspace");
}

export async function saveCase(k: CaseRecord): Promise<void> {
  await fs.mkdir(workspaceDir(k.id), { recursive: true });
  const file = path.join(caseDir(k.id), "case.json");
  await fs.writeFile(file, JSON.stringify(k, null, 2), "utf8");
}

export async function loadCase(id: string): Promise<CaseRecord | null> {
  try {
    const raw = await fs.readFile(path.join(caseDir(id), "case.json"), "utf8");
    return migrate(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function listCases(): Promise<CaseRecord[]> {
  let ids: string[];
  try {
    ids = await fs.readdir(ROOT);
  } catch {
    return [];
  }
  const loaded = await Promise.all(ids.map(loadCase));
  return loaded
    .filter((k): k is CaseRecord => k !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function deleteCase(id: string): Promise<void> {
  await fs.rm(caseDir(id), { recursive: true, force: true });
}
