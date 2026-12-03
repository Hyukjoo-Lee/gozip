// Claude가 파일을 고친 뒤(Edit/Write) frontend/와 backend/ 파일을 Prettier로 정리합니다.
// Mac·Windows 둘 다 되도록 Node로 씁니다. 원본 interior-erp.html은 대상 폴더 밖이라 건드리지 않습니다.
import { execFileSync } from "node:child_process";
import path from "node:path";

let input = "";
for await (const chunk of process.stdin) input += chunk;

const file = JSON.parse(input || "{}").tool_input?.file_path;
if (!file) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const project = ["frontend", "backend"]
  .map((name) => path.join(root, name))
  .find((directory) => {
    const rel = path.relative(directory, path.resolve(file));
    return !rel.startsWith("..") && !path.isAbsolute(rel);
  });
if (!project) process.exit(0);
const rel = path.relative(project, path.resolve(file));
if (!/\.(js|jsx|css|json|html|md|java|yml|yaml)$/.test(file)) process.exit(0);

try {
  execFileSync(
    process.execPath,
    [
      path.join(project, "node_modules/prettier/bin/prettier.cjs"),
      "--write",
      "--ignore-unknown",
      rel,
    ],
    {
      cwd: project,
      stdio: "ignore",
    },
  );
} catch {
  // 정리에 실패해도 작업은 계속합니다.
}
