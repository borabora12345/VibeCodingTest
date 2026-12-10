# Scoping questionnaire and risk catalog

The [Global questionnaire JSON](templates/global-questionnaires.json) defines the five scoping questions, their answer choices and assessment triggers, and three assessment types with 20 risk rows each. The questions, rules, rows, and defaults are proposed for business sign-off.

## Scoping decision matrix

| Question | Available answers | Assessment triggered |
| --- | --- | --- |
| CQ-01. Who provides the product and does it rely on suppliers? | Our company with no third-party suppliers, our company with third-party suppliers, a partner, or both our company and a partner | Third-party and Conduct Risk for any answer involving suppliers or a partner |
| CQ-04. What is the highest confidentiality of data the product uses? | Public, Internal, Confidential, Restricted | Technology and Operational Risk for Confidential or Restricted |
| CQ-05. What kind of personal data does the product use? | No personal data, personal data with no sensitive personal data, sensitive personal data | Data Protection for either answer that includes personal data |
| CQ-06. Which technologies does the product use or depend on? | AI, automated decisions affecting customers, IT critical to product delivery, or None of these | Technology and Operational Risk if any listed technology applies |
| CQ-07. Could the product reasonably attract adverse media coverage? | Yes, No | Third-party and Conduct Risk for Yes |

CQ-06 accepts multiple selections. Its None of these option is exclusive. The other questions accept one answer. Evaluate every matching rule and create one assessment per triggered type, even if several answers trigger it. A successfully evaluated questionnaire can produce zero assessments. The product market is already captured on the product and still controls routing.

## Assessment forms and owner groups

| Assessment | Rows by owner function | Total |
| --- | --- | ---: |
| TP · Third-party and Conduct Risk | 6 Compliance, 6 Data Protection, 8 ORM | 20 |
| DP · Data Protection | 8 Data Protection, 6 InfoSec, 6 ORM | 20 |
| TO · Technology and Operational Risk | 7 InfoSec, 7 ITRisk, 6 ORM | 20 |

The JSON restricts row owners to NFR, Compliance, ORM, Data Protection, InfoSec, and ITRisk. The [routing rules](roles-and-routing.md) resolve each row owner to the product's local or Global group. Each row has a stable ID, a name, a description of the risk, a default inherent risk level, and a default applicability setting.

The [risk assessment table](workflow-and-rules.md#risk-assessment-table) displays the template rows under their owner-group headings. The risk description and editable response fields are visible directly in each row.

For example, TP-13 is **Supplier service levels**, owned by ORM. It starts as applicable with inherent risk High because missed response or resolution targets could leave customers without timely support. The requester can change the inherent rating and applicability, record their own rationale, and supply the controls and residual rating.

## Static template configuration

The [repository JSON](templates/global-questionnaires.json) is the application's source for rendering. In the first iteration, a single static template set serves every market and Global. Template changes are managed through code releases.

Store the template ID and version with submissions for traceability. Evaluate triggers against stable question and option IDs and validate row owners against the allowed group list. Runtime template administration and migration between template versions are outside this iteration.

## Global and local Travel Insurance example

Global Travel Insurance is offered by a partner, uses Internal and sensitive personal data, and selects None of these for technology and No for adverse media. The sample mapping triggers Third-party and Conduct Risk and Data Protection. Once it is Launched, a local variant can prefill the product definition and all scoping and assessment answers. If the requester identifies a critical IT service when reviewing local scoping, it additionally triggers Technology and Operational Risk.

Combine inherited and locally triggered types and create one child assessment per type. The inheritance snapshot retains the parent's answers. With the shared static template, scoping answers and risk responses prefill by question and row ID. A locally triggered assessment with no parent answers starts with its template defaults. Every child assessment follows its local approval route.
