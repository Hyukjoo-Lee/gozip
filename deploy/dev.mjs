// macOS·Windows 공통 개발 실행 도구. 실제 비밀번호는 출력하지 않습니다.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { execFileSync, spawnSync } from "node:child_process";

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const secretKeys = {
  "admin-password": "ORACLE_ADMIN_PASSWORD",
  "app-password": "DB_PASSWORD",
  "test-password": "ORACLE_TEST_PASSWORD",
};

export function initialize(projectRoot = root) {
  const directory = join(projectRoot, "deploy/oracle");
  const file = join(directory, ".env");
  if (!existsSync(file)) {
    const config = parseEnv(
      readFileSync(join(directory, ".env.example"), "utf8"),
    );
    for (const key of Object.values(secretKeys)) {
      config[key] = "Gz" + randomBytes(20).toString("hex") + "Aa7";
    }
    writeFileSync(
      file,
      Object.entries(config)
        .map(([k, v]) => `${k}=${v}`)
        .join("\n") + "\n",
      { flag: "wx", mode: 0o600 },
    );
    console.log(
      "Oracle 개발 설정과 임의 비밀번호를 생성했습니다: deploy/oracle/.env",
    );
  }
  const config = parseEnv(readFileSync(file, "utf8"));
  if (
    !/^\d+$/.test(config.ORACLE_PORT || "") ||
    +config.ORACLE_PORT < 1024 ||
    +config.ORACLE_PORT > 65535
  ) {
    throw new Error("ORACLE_PORT는 1024~65535 사이의 포트여야 합니다.");
  }
  for (const key of Object.values(secretKeys)) {
    // 특수문자도 받습니다. 다만 따옴표·역슬래시·$·`·#·공백은 .env와 DB 계정 만들기에서 깨지므로 뺍니다.
    if (
      !/^[A-Za-z0-9!%&()*+,./:;<=>?@[\]^_{|}~-]{10,128}$/.test(
        config[key] || "",
      )
    ) {
      throw new Error(
        `${key}는 10~128자로 설정해 주세요. 영문·숫자와 특수문자를 쓸 수 있고, 따옴표(' ")·역슬래시·$·\`·#·공백은 쓸 수 없습니다.`,
      );
    }
  }
  const secrets = join(directory, ".secrets");
  mkdirSync(secrets, { recursive: true, mode: 0o700 });
  for (const [name, key] of Object.entries(secretKeys)) {
    const target = join(secrets, name);
    if (existsSync(target)) {
      if (readFileSync(target, "utf8") !== config[key]) {
        throw new Error(
          "기존 비밀번호 파일과 .env가 다릅니다. DB 계정 비밀번호 변경 절차는 README를 확인해 주세요.",
        );
      }
    } else {
      // 상위 폴더는 현재 사용자만 접근. 컨테이너의 Oracle 사용자는 마운트된 파일을 읽습니다.
      writeFileSync(target, config[key], { flag: "wx", mode: 0o444 });
    }
  }
  return config;
}

export function backendEnvironment(config, projectRoot = root) {
  const url = `jdbc:oracle:thin:@//127.0.0.1:${config.ORACLE_PORT}/FREEPDB1`;
  return {
    ...process.env,
    SPRING_PROFILES_ACTIVE: "dev",
    DB_URL: url,
    DB_USERNAME: "GOZIP_DEV",
    DB_PASSWORD: config.DB_PASSWORD,
    // 다른 프로젝트에서 쓰던 Spring 접속 환경 변수가 있어도 GOZIP 전용 DB로 연결합니다.
    SPRING_DATASOURCE_URL: url,
    SPRING_DATASOURCE_USERNAME: "GOZIP_DEV",
    SPRING_DATASOURCE_PASSWORD: config.DB_PASSWORD,
    SPRING_DATASOURCE_DRIVER_CLASS_NAME: "oracle.jdbc.OracleDriver",
    SPRING_FLYWAY_URL: url,
    SPRING_FLYWAY_USER: "GOZIP_DEV",
    SPRING_FLYWAY_PASSWORD: config.DB_PASSWORD,
    PHOTO_DIRECTORY: join(projectRoot, "backend/data/photos"),
    // 계정이 하나도 없을 때만 첫 관리자를 만듭니다. 비밀번호는 deploy/oracle/.env에만 둡니다.
    GOZIP_ADMIN_LOGIN: config.GOZIP_ADMIN_LOGIN || "admin",
    GOZIP_ADMIN_PASSWORD: config.GOZIP_ADMIN_PASSWORD || "",
  };
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: "inherit",
    ...options,
  });
  if (result.error)
    throw new Error(`${command} 실행 실패. 설치와 실행 경로를 확인해 주세요.`);
  if (result.status !== 0)
    throw new Error(`${command} 실행에 실패했습니다. 위 기록을 확인해 주세요.`);
}

function compose(config, args) {
  run(
    "docker",
    [
      "compose",
      "--project-name",
      "gozip-dev",
      "--env-file",
      join(root, "deploy/oracle/.env"),
      "-f",
      join(root, "deploy/oracle/compose.yml"),
      ...args,
    ],
    {
      env: { ...process.env, ORACLE_PORT: config.ORACLE_PORT },
    },
  );
}

function startDatabase(config) {
  console.log(
    `GOZIP Oracle 시작: 127.0.0.1:${config.ORACLE_PORT}, 준비될 때까지 최대 10분 대기합니다.`,
  );
  compose(config, ["up", "--detach", "--wait", "--wait-timeout", "600"]);
}

function gradle(args, env) {
  if (process.platform === "darwin") {
    try {
      env.JAVA_HOME = execFileSync("/usr/libexec/java_home", ["-v", "21"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
    } catch {
      throw new Error(
        "Java 21을 설치하고 README의 JAVA_HOME 설정을 확인해 주세요.",
      );
    }
  }
  const cwd = join(root, "backend");
  if (process.platform === "win32")
    run("cmd.exe", ["/d", "/c", "gradlew.bat", ...args], { cwd, env });
  else run(join(cwd, "gradlew"), args, { cwd, env });
}

export function main(command, options = []) {
  if (+process.versions.node.split(".")[0] < 24)
    throw new Error("Node.js 24 이상이 필요합니다.");
  if (command === "frontend") {
    console.log("프론트를 서버 저장 모드로 시작합니다: http://localhost:3000");
    run(
      process.execPath,
      [join(root, "frontend/node_modules/vite/bin/vite.js")],
      {
        cwd: join(root, "frontend"),
        env: { ...process.env, VITE_STORE_MODE: "server" },
      },
    );
    return;
  }
  if (command === "migrate-store") {
    if (options.some((option) => option !== "--apply") || options.length > 1)
      throw new Error("사용법: node deploy/dev.mjs migrate-store [--apply]");
    const report = join(
      root,
      "data-export",
      `relational-${Date.now()}-${randomBytes(4).toString("hex")}.json`,
    );
    console.log(
      options.includes("--apply")
        ? "서버 입력을 중지한 상태에서 실행하세요. 최신 DB 백업 → 업무 테이블 생성 → 변환·원본 대조 → 저장소 전환을 진행합니다."
        : "최신 DB 기록의 필드·길이·정밀도·연결 관계를 검사합니다. DB는 변경하지 않습니다.",
    );
    gradle(
      [
        "migrateStore",
        `-PmigrationReport64=${Buffer.from(report).toString("base64url")}`,
        `-PmigrationApply=${options.includes("--apply")}`,
        "--no-daemon",
      ],
      backendEnvironment(initialize()),
    );
    console.log(`변환 보고서: ${report}`);
    return;
  }
  if (command === "import-data") {
    const fileIndex = options.indexOf("--file");
    if (
      fileIndex < 0 ||
      !options[fileIndex + 1] ||
      options.filter((x) => x === "--file").length !== 1 ||
      options.some(
        (x, i) => i !== fileIndex && i !== fileIndex + 1 && x !== "--apply",
      )
    ) {
      throw new Error(
        "사용법: node deploy/dev.mjs import-data --file <JSON 경로> [--apply]",
      );
    }
    if (!existsSync(join(root, "deploy/oracle/.env")))
      throw new Error("먼저 init과 db-up으로 로컬 DB를 준비해 주세요.");
    const file = resolve(options[fileIndex + 1]);
    if (!existsSync(file))
      throw new Error("입력 JSON 파일을 찾을 수 없습니다.");
    const report = join(
      root,
      "data-export",
      `import-${Date.now()}-${randomBytes(4).toString("hex")}.json`,
    );
    const apply = options.includes("--apply");
    console.log(
      apply
        ? "기존 기록 백업 → 중복 재검사 → 전체 입력·원본 비교 후 커밋합니다."
        : "JSON과 대상 DB를 검사합니다. DB는 변경하지 않습니다.",
    );
    gradle(
      [
        "importData",
        `-PimportFile64=${Buffer.from(file).toString("base64url")}`,
        `-PimportReport64=${Buffer.from(report).toString("base64url")}`,
        `-PimportApply=${apply}`,
        "--no-daemon",
      ],
      backendEnvironment(initialize()),
    );
    console.log(`이관 보고서: ${report}`);
    return;
  }
  if (
    ![
      "init",
      "db-up",
      "db-stop",
      "db-status",
      "backend",
      "test-oracle",
    ].includes(command)
  ) {
    throw new Error(
      "사용법: node deploy/dev.mjs init|db-up|db-stop|db-status|backend|frontend|test-oracle",
    );
  }
  const config = initialize();
  if (command === "init") return;
  if (command === "db-stop") {
    console.log("GOZIP Oracle을 정상 종료합니다. 저장 볼륨은 유지합니다.");
    compose(config, ["stop", "oracle"]);
    return;
  }
  if (command === "db-status") return compose(config, ["ps"]);
  startDatabase(config);
  if (command === "backend") {
    console.log(
      "Oracle 연결·Flyway 적용 후 백엔드를 시작합니다: http://localhost:8080",
    );
    gradle(["bootRun"], backendEnvironment(config));
  } else if (command === "test-oracle") {
    console.log(
      "전용 GOZIP_TEST 계정의 가짜 데이터로 Oracle 통합 테스트를 실행합니다.",
    );
    gradle(["oracleTest", "--no-daemon"], {
      ...backendEnvironment(config),
      GOZIP_TEST_DB_URL: backendEnvironment(config).DB_URL,
      GOZIP_TEST_DB_PASSWORD: config.ORACLE_TEST_PASSWORD,
    });
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    main(process.argv[2], process.argv.slice(3));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
