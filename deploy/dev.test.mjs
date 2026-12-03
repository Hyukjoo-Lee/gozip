import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  copyFileSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backendEnvironment, initialize, root } from "./dev.mjs";

const temporary = [];
afterEach(() => {
  for (const directory of temporary.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

function fixture() {
  const directory = mkdtempSync(join(tmpdir(), "gozip-config-test-"));
  temporary.push(directory);
  mkdirSync(join(directory, "deploy/oracle"), { recursive: true });
  copyFileSync(
    join(root, "deploy/oracle/.env.example"),
    join(directory, "deploy/oracle/.env.example"),
  );
  return directory;
}

test("초기 비밀번호는 서로 다르게 만들고 재실행해도 설정과 비밀번호를 유지한다", () => {
  const directory = fixture();
  const config = initialize(directory);
  assert.notEqual(config.DB_PASSWORD, config.ORACLE_ADMIN_PASSWORD);
  assert.notEqual(config.DB_PASSWORD, config.ORACLE_TEST_PASSWORD);
  const original = readFileSync(join(directory, "deploy/oracle/.env"), "utf8");
  assert.deepEqual(initialize(directory), config);
  assert.equal(
    readFileSync(join(directory, "deploy/oracle/.env"), "utf8"),
    original,
  );
  assert.equal(
    readFileSync(
      join(directory, "deploy/oracle/.secrets/app-password"),
      "utf8",
    ),
    config.DB_PASSWORD,
  );
});

test("기존 설정이 잘못되었을 때 덮어쓰지 않고 중단한다", () => {
  const directory = fixture();
  const original = "ORACLE_PORT=wrong\nDB_PASSWORD=keep-existing\n";
  writeFileSync(join(directory, "deploy/oracle/.env"), original);
  assert.throws(() => initialize(directory), /ORACLE_PORT/);
  assert.equal(
    readFileSync(join(directory, "deploy/oracle/.env"), "utf8"),
    original,
  );
});

test("비밀번호 파일이 설정과 다르면 자동으로 바꾸지 않는다", () => {
  const directory = fixture();
  initialize(directory);
  const file = join(directory, "deploy/oracle/.env");
  writeFileSync(
    file,
    readFileSync(file, "utf8").replace(
      /DB_PASSWORD=.*/,
      "DB_PASSWORD=DifferentPassword123456",
    ),
  );
  assert.throws(() => initialize(directory), /비밀번호 파일과 .env가 다릅니다/);
});

test("백엔드 실행은 개발 전용 계정과 해당 Oracle 포트·사진 경로를 사용한다", () => {
  const config = { ORACLE_PORT: "21522", DB_PASSWORD: "fake-password" };
  const env = backendEnvironment(config);
  assert.equal(env.SPRING_PROFILES_ACTIVE, "dev");
  assert.equal(env.DB_USERNAME, "GOZIP_DEV");
  assert.equal(env.DB_PASSWORD, "fake-password");
  assert.equal(env.SPRING_DATASOURCE_USERNAME, "GOZIP_DEV");
  assert.equal(env.SPRING_FLYWAY_USER, "GOZIP_DEV");
  assert.equal(env.SPRING_DATASOURCE_URL, env.DB_URL);
  assert.equal(env.DB_URL, "jdbc:oracle:thin:@//127.0.0.1:21522/FREEPDB1");
  assert.equal(env.PHOTO_DIRECTORY, join(root, "backend/data/photos"));
});
