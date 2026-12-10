# Product Risk

A local POC for taking a new consumer product from proposal through risk assessment and launch. Travel Insurance is the worked example in the [business specifications](specifications/README.md).

| Area | Contents |
| --- | --- |
| [Backend](backend/) | Java 21 and Spring Boot API. It validates submissions, controls workflow transitions, and records approvals against the submitted revision. |
| [Frontend](frontend/) | React workspace for intake, scoping, section review, challenges, and launch. |
| [Database](database/) | PostgreSQL 16 development service and Flyway migrations. |
| [Specifications](specifications/) | BA artifacts and the [Global questionnaire JSON](specifications/templates/global-questionnaires.json) used by the running application. |

## Prerequisites

Use Java 21, Maven, and Node.js 22.12 or newer with npm. Run PostgreSQL 16 through Docker Compose or connect to an existing PostgreSQL database. The API test also needs Python 3.10 or newer and uses the standard library.

## Build

Run these commands from the project root.

```sh
mvn -f backend/pom.xml package
npm --prefix frontend ci
npm --prefix frontend run build
```

Maven writes `backend/target/risk-assessment-0.1.0.jar` and packages the Flyway migrations and Global questionnaire JSON. Vite writes the React bundle to `frontend/dist/`. Building does not require the database to be running.

## Run locally

Start PostgreSQL, then start the backend. Flyway applies the migrations and seeds the demo accounts when the backend starts.

```sh
docker compose -f database/compose.yml up -d --wait
java -jar backend/target/risk-assessment-0.1.0.jar
```

Run the frontend in a second terminal.

```sh
npm --prefix frontend run dev
```

Open [Product Risk](http://127.0.0.1:5173) and sign in as `requester-nl` or another demo account with the password `password`. The API listens at `http://127.0.0.1:8080` by default. Vite proxies `/api` to it.

### Development and support commands

| Command from the project root | Use |
| --- | --- |
| `mvn -f backend/pom.xml spring-boot:run` | Run the backend directly from source during development. |
| `npm --prefix frontend run dev` | Serve React with live updates. |
| `npm --prefix frontend run preview` | Serve the built bundle at [localhost:4173](http://127.0.0.1:4173). Run the frontend build first. |
| `docker compose -f database/compose.yml ps` | Check whether PostgreSQL is running and healthy. |
| `docker compose -f database/compose.yml logs -f postgres` | Follow the PostgreSQL logs. |
| `docker compose -f database/compose.yml down` | Stop the database container and retain its named data volume. |

| Setting | Default and purpose |
| --- | --- |
| `RISK_DATABASE_URL` | `jdbc:postgresql://127.0.0.1:5432/risk_assessment`, the backend's database connection |
| `RISK_DATABASE_USER` and `RISK_DATABASE_PASSWORD` | `risk` and `risk-local`, the default database credentials |
| `RISK_DB_PORT` | `5432`, the Compose host port. Use the same port in `RISK_DATABASE_URL` when overriding it. |
| `RISK_PORT` | `8080`, the backend HTTP port |
| `RISK_API_ORIGIN` | `http://127.0.0.1:8080`, the backend origin used by Vite and the Python API test |
| `RISK_DEMO_PASSWORD` | `password` for demo sign-in. If overridden, pass the same value to the tests. |

## Try a product

1. Sign in as `requester-nl`, create a product, and submit its details. Switch to `manager-nl` to approve the proposal.
2. As the requester, complete scoping. Choosing a partner and sensitive personal data triggers Third-party and Conduct Risk and Data Protection. Complete the applicable risk rows and submit the assessments.
3. Switch to the owner accounts shown in **Next in workflow**. For example, `compliance-nl`, `privacy-nl`, and `orm-nl` review the sections they own. To try the shared draft, open a Compliance review as `compliance-nl` and `compliance2-nl` in separate browser contexts.
4. Sign in as `manager-nl` to give the final assessment approval once the sections have been approved. To test a challenge, select a row and return it with feedback. The requester revises the selected row, the affected group reapproves, and the assessment returns to the manager.
5. Sign back in as the requester to record launch once all required assessments are approved.

Accounts with `-global` and `-uk` suffixes use the same roles in those scopes. Launch a Global product first, then use a local requester account to create a variant with prefilled answers and its own approvals.

## Automated tests

Both tests add fictional products. Run them with a disposable database. To keep test data in its own Compose project, start the following services in separate terminals after building the project.

```sh
RISK_DB_PORT=55433 docker compose -p product-risk-test -f database/compose.yml up -d --wait
RISK_PORT=8081 RISK_DATABASE_URL=jdbc:postgresql://127.0.0.1:55433/risk_assessment \
  java -jar backend/target/risk-assessment-0.1.0.jar
```

```sh
RISK_API_ORIGIN=http://127.0.0.1:8081 npm --prefix frontend run preview -- --port 4174 --strictPort
```

### API workflow integration test

[`backend/verify_workflow.py`](backend/verify_workflow.py) checks scoped access, risk-answer validation, parallel assessments, shared drafts, both challenge paths, a retried launch, Global inheritance, and launch with zero required assessments. It needs the running backend and PostgreSQL.

```sh
RISK_API_ORIGIN=http://127.0.0.1:8081 RISK_DEMO_PASSWORD=password \
  python3 backend/verify_workflow.py
```

For a disposable backend running on the default port, omit `RISK_API_ORIGIN`.

### Browser smoke test

[`frontend/scripts/verify_browser.mjs`](frontend/scripts/verify_browser.mjs) uses Playwright to check sign-in, intake and scoping, the grouped risk table, inline validation, saving incomplete drafts, and applying the same validation during challenge rework. It needs both the backend and the frontend.

```sh
npm --prefix frontend exec -- playwright install chromium
RISK_WEB_ORIGIN=http://127.0.0.1:4174 npm --prefix frontend run test:browser
```

The browser test defaults to `http://127.0.0.1:5173` and the demo password `password`. Set `RISK_CHROME_EXECUTABLE` to use an installed Chrome binary, or `RISK_SMOKE_SCREENSHOT` to save a screenshot of the final assessment view.

Stop the test backend and preview with Ctrl+C. Stop the separate test database container with:

```sh
docker compose -p product-risk-test -f database/compose.yml down
```
