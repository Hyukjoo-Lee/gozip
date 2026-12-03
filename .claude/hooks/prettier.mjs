// Claude가 파일을 고친 뒤(Edit/Write) frontend/ 안의 파일을 Prettier로 정리합니다.
// Mac·Windows 둘 다 되도록 Node로 씁니다. 원본 interior-erp.html은 frontend 밖이라 건드리지 않습니다.
import { execFileSync } from "node:child_process";
import path from "node:path";

let input = "";
for await (const chunk of process.stdin) input += chunk;

const file = JSON.parse(input || "{}").tool_input?.file_path;
if (!file) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const frontend = path.join(root, "frontend");
const rel = path.relative(frontend, path.resolve(file));
if (rel.startsWith("..") || path.isAbsolute(rel)) process.exit(0);
if (!/\.(js|jsx|css|json|html|md)$/.test(file)) process.exit(0);

try {
  execFileSync("npx", ["prettier", "--write", "--ignore-unknown", rel], {
    cwd: frontend,
    stdio: "ignore",
    shell: process.platform === "win32",
  });
} catch {
  // 정리에 실패해도 작업은 계속합니다.
}
