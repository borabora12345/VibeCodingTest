# Risk Desk

A Spring Boot and React demo for consumer product proposals and risk assessments.

## Run locally

Requires Java 21, Maven 3.9, and Node.js 20.19+ or 22.12+.

```sh
npm --prefix frontend ci
npm --prefix frontend run build
mvn package
java -jar target/risk-desk-1.0.0.jar
```

Open http://localhost:3000. The frontend build writes its assets to the Maven output directory. After `mvn clean`, rebuild the frontend before packaging.

The demo stores proposals and questionnaire versions in a local H2 database under `data/`. Spring JDBC can also use PostgreSQL by setting `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, and `SPRING_DATASOURCE_PASSWORD`.

## Complete an assessment

1. As **Requester**, open **Pocket Rewards**, which already has proposal approval. Select yes for personal data and no for payments to generate the published Data privacy assessment.
2. Use the applicability checkboxes and fill in the cells across each row. Hover over a risk title for its description, or activate the title to expand it. The risk group selector can narrow the table to one owner.
3. Save a draft to return later, or submit the completed responses together. Applicable risks need both ratings and all three explanations. Unchecked risks need an applicability rationale.
4. Switch to a risk owner such as **Data** to approve or challenge its rows. As **Requester**, edit a challenged row and respond in its Review cell. After every row is approved, switch to **Manager** and then **Form owner** to give the final approvals.
5. As **Requester**, record launch.

**Everyday Wallet** starts at manager review. Payments can trigger a separate assessment. UK payments assessments include a **Regional owner** approval between Manager and Form owner. **Travel Perks** shows a completed launch.

## Manage questionnaire versions

Select the **Form owner** demo role and open **Questionnaires**. Create a questionnaire or open an existing one. Select the classification answer that makes it apply. Add, remove, or reorder risk rows, and set each row’s name, description, owner, default applicability, and optional default answers.

**Save draft** keeps changes in the library. **Publish** makes an immutable numbered version active for future matching classifications. Use the version selector to inspect previous publications. Existing assessments store the content and version they started with, including older demo assessments that predate the library.

The initial catalog contains two 24-risk questionnaires in `src/main/resources/questionnaires.json`. The app imports them on first use and reads saved versions from the database for future classifications.

## Demo assumptions

The Form owner role manages the shared demo library. Company sign-in and scoped access are needed for real records. Country represents both market and requester location in the demo. Questionnaire versions configure risk rows and default answers within the common set of assessment columns. Classification supports personal data and payments triggers. Zero-assessment classifications pass the launch gate. Returning a final assessment reopens every row and restarts the final approval sequence. Launch is recorded in Risk Desk.
