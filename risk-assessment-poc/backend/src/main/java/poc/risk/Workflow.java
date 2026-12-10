package poc.risk;

import static poc.risk.ApiErrors.conflict;
import static poc.risk.ApiErrors.forbidden;
import static poc.risk.ApiErrors.invalid;
import static poc.risk.ApiErrors.missing;
import static poc.risk.ApiErrors.require;
import static poc.risk.WorkflowStore.Actor.MANAGER;
import static poc.risk.WorkflowStore.Actor.REQUESTER;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import poc.risk.WorkflowStore.Actor;
import poc.risk.WorkflowStore.Assessment;
import poc.risk.WorkflowStore.Draft;
import poc.risk.WorkflowStore.Event;
import poc.risk.WorkflowStore.Product;
import poc.risk.WorkflowStore.Section;

@Service
class Workflow {
    private static final Set<String> DETAIL_FIELDS = Set.of(
            "name", "purpose", "category", "clientGroup", "summary", "plannedLaunchDate");

    private final WorkflowStore store;
    private final Templates templates;
    private final JdbcClient jdbc;
    private final ObjectMapper json;

    record Create(UUID id, String creationType, UUID parentId) {}
    record Command(UUID requestId, Integer expectedRevision, String action, UUID assessmentId, JsonNode data) {}
    record DraftInput(UUID assessmentId, Integer expectedRevision, JsonNode contents) {}
    record Summary(UUID id, String name, String market, String status, OffsetDateTime updatedAt) {}
    record Route(String role, String market, List<Actor> members) {}
    record AssessmentView(UUID id, String typeId, int templateVersion, String status, JsonNode answers,
                          List<Section> sections, List<String> actions, JsonNode challengedRows, Draft draft,
                          List<Event> events, List<Route> routing, String visibleOwner, boolean inherited) {}
    record ProductView(UUID id, String market, UUID parentId, int revision, String status, JsonNode details,
                       JsonNode scopeAnswers, JsonNode matchedRules, List<String> actions, Draft draft,
                       List<AssessmentView> assessments, List<Event> events, List<Route> routing) {}

    Workflow(WorkflowStore store, Templates templates, JdbcClient jdbc, ObjectMapper json) {
        this.store = store;
        this.templates = templates;
        this.jdbc = jdbc;
        this.json = json;
    }

    List<Summary> products(Actor actor) {
        return store.products(actor).stream().map(this::summary).toList();
    }

    List<Summary> parents(Actor actor) {
        if (!actor.requester() || actor.market().equals("GLOBAL")) {
            throw forbidden();
        }
        return store.launchedParents().stream().map(this::summary).toList();
    }

    private Summary summary(Product product) {
        String name = displayDetails(product).path("name").asText();
        return new Summary(product.id(), name.isBlank() ? "Untitled product" : name,
                product.market(), product.status(), product.updatedAt());
    }

    private ObjectNode displayDetails(Product product) {
        if (!product.status().equals("DRAFT")) {
            return product.details();
        }
        Draft draft = store.draft(product.id(), "product:DRAFT");
        ObjectNode details = product.details().deepCopy();
        if (draft != null) {
            DETAIL_FIELDS.forEach(field -> {
                if (draft.contents().path(field).isTextual()) {
                    details.put(field, draft.contents().path(field).asText());
                }
            });
        }
        return details;
    }

    @Transactional
    ProductView create(Actor actor, Create request) {
        if (!actor.requester()) {
            throw forbidden();
        }
        require(request.id() != null, "A creation request ID is required.");
        require("NEW".equals(request.creationType()) || "VARIANT".equals(request.creationType()),
                "Choose new product or local variant.");
        boolean variant = request.creationType().equals("VARIANT");
        require(variant == (request.parentId() != null), "Select a Global parent only for a local variant.");
        ObjectNode details = json.createObjectNode();
        ObjectNode scope = json.createObjectNode();
        ObjectNode snapshot = json.createObjectNode();
        if (variant) {
            require(!actor.market().equals("GLOBAL"), "A local variant requires a local requester group.");
            Product parent = store.product(request.parentId(), false);
            require(parent.market().equals("GLOBAL") && parent.status().equals("LAUNCHED"),
                    "Select a launched Global product.");
            details = parent.details().deepCopy();
            scope = parent.scopeAnswers().deepCopy();
            snapshot.put("parentRevision", parent.revision()).set("details", details);
            snapshot.set("scopeAnswers", scope);
            ObjectNode inherited = snapshot.putObject("assessments");
            for (Assessment assessment : store.assessments(parent.id())) {
                ObjectNode source = inherited.putObject(assessment.typeId());
                source.put("id", assessment.id().toString()).put("templateVersion", assessment.templateVersion());
                source.set("answers", templates.defaults(templates.form(assessment.typeId()), assessment.answers()));
            }
        }
        int created = jdbc.sql("""
                insert into product (id, market, parent_id, requester, details, scope_answers, inherited)
                values (?, ?, ?, ?, ?::jsonb, ?::jsonb, ?::jsonb) on conflict (id) do nothing
                """).params(request.id(), actor.market(), request.parentId(), actor.username(),
                        details.toString(), scope.toString(), snapshot.toString()).update();
        Product product = store.product(request.id(), true);
        if (!actor.username().equals(product.requester()) || !Objects.equals(product.parentId(), request.parentId())) {
            throw conflict("This creation request ID was already used.");
        }
        if (created == 1) {
            store.event(actor, product.id(), null, null, "PRODUCT_CREATED", 0, null,
                    json.createObjectNode().put("creationType", request.creationType()));
        }
        return view(actor, product);
    }

    @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    ProductView get(Actor actor, UUID id) {
        return view(actor, store.product(id, false));
    }

    @Transactional
    ProductView command(Actor actor, UUID id, Command command) {
        Product p = store.product(id, true);
        requireVisible(actor, p);
        require(command.requestId() != null && command.expectedRevision() != null && command.action() != null,
                "The action, request ID, and revision are required.");
        JsonNode data = command.data() == null ? json.createObjectNode() : command.data();
        require(data.isObject(), "Action data must be an object.");
        String fingerprint = command.action() + "|" + command.assessmentId() + "|" + data;
        var previous = jdbc.sql("""
                select fingerprint from workflow_command where product_id = ? and request_id = ? and actor = ?
                """).params(id, command.requestId(), actor.username()).query(String.class).optional();
        if (previous.isPresent()) {
            if (!previous.get().equals(fingerprint)) {
                throw conflict("This request ID was already used for a different action.");
            }
            return view(actor, p);
        }
        if (command.expectedRevision() != p.revision()) {
            throw conflict("The workflow changed. Refresh and review the current submission before proceeding.");
        }
        Assessment assessment = command.assessmentId() == null ? null : store.assessment(id, command.assessmentId());
        List<Section> sections = assessment == null ? List.of() : store.sections(assessment.id());
        List<String> actions = assessment == null ? productActions(actor, p) : assessmentActions(actor, assessment, sections);
        if (!actions.contains(command.action())) {
            throw forbidden();
        }
        int revision = p.revision() + 1;
        switch (command.action()) {
            case "submit-intake" -> submitIntake(actor, p, data, revision);
            case "approve-intake", "decline-intake" -> intakeDecision(actor, p, command.action(), data, revision);
            case "submit-scoping" -> submitScoping(actor, p, data, revision);
            case "launch" -> launch(actor, p, revision);
            case "submit-assessment", "resubmit-rows" ->
                    submitAssessment(actor, p, assessment, sections, data, revision, command.action().equals("resubmit-rows"));
            case "approve-section" -> approveSection(actor, p, assessment, sections, revision);
            case "challenge-section", "challenge-assessment" ->
                    challenge(actor, p, assessment, sections, data, revision, command.action().equals("challenge-assessment"));
            case "approve-assessment" -> approveAssessment(actor, p, assessment, revision);
            default -> throw invalid("Unknown action.");
        }
        jdbc.sql("update product set revision = ?, updated_at = now() where id = ?").params(revision, id).update();
        int registered = jdbc.sql("""
                insert into workflow_command (product_id, request_id, actor, fingerprint)
                values (?, ?, ?, ?) on conflict do nothing
                """).params(id, command.requestId(), actor.username(), fingerprint).update();
        if (registered != 1) {
            throw conflict("This request ID was already used.");
        }
        return view(actor, store.product(id, false));
    }

    @Transactional
    Draft saveDraft(Actor actor, UUID productId, DraftInput input) {
        Product product = store.product(productId, true);
        requireVisible(actor, product);
        Assessment assessment = input.assessmentId() == null ? null : store.assessment(productId, input.assessmentId());
        List<Section> sections = assessment == null ? List.of() : store.sections(assessment.id());
        String key = draftKey(actor, product, assessment, sections);
        if (key == null) {
            throw forbidden();
        }
        require(input.expectedRevision() != null && input.contents() != null && input.contents().isObject(),
                "The draft revision and contents are required.");
        require(input.contents().toString().length() <= 180_000, "This draft is too large.");
        Draft existing = store.draft(productId, key);
        int actual = existing == null ? 0 : existing.revision();
        if (input.expectedRevision() != actual) {
            throw conflict("Someone saved a newer shared draft. Reload before saving again.");
        }
        jdbc.sql("""
                insert into shared_draft (product_id, work_key, owner_role, revision, contents, updated_by)
                values (?, ?, ?, ?, ?::jsonb, ?)
                on conflict (product_id, work_key) do update set revision = excluded.revision,
                    contents = excluded.contents, updated_by = excluded.updated_by, updated_at = now()
                """).params(productId, key, actor.role(), actual + 1, input.contents().toString(), actor.username()).update();
        return store.draft(productId, key);
    }

    private String draftKey(Actor actor, Product product, Assessment assessment, List<Section> sections) {
        if (assessment == null) {
            return productActions(actor, product).isEmpty() || product.status().equals("READY_FOR_LAUNCH")
                    ? null : "product:" + product.status();
        }
        if (assessmentActions(actor, assessment, sections).isEmpty()) {
            return null;
        }
        if (actor.requester()) {
            return assessment.id() + ":requester";
        }
        Integer revision = actor.manager() ? assessment.submittedRevision()
                : sections.stream().filter(section -> section.owner().equals(actor.role())).findFirst()
                        .orElseThrow().submittedRevision();
        return assessment.id() + ":" + actor.role() + ":" + revision;
    }

    private void state(UUID product, String status) {
        jdbc.sql("update product set status = ? where id = ?").params(status, product).update();
    }

    private void submitIntake(Actor actor, Product p, JsonNode body, int revision) {
        ObjectNode details = json.createObjectNode();
        for (String field : DETAIL_FIELDS) {
            String value = body.path(field).asText().strip();
            require(value.length() <= 5_000, "Product field " + field + " is too long.");
            require(field.equals("plannedLaunchDate") || !value.isBlank(), "Product field " + field + " is required.");
            if (field.equals("plannedLaunchDate") && !value.isEmpty()) {
                try {
                    java.time.LocalDate.parse(value);
                } catch (java.time.format.DateTimeParseException e) {
                    throw invalid("Provide a valid planned launch date.");
                }
            }
            details.put(field, value);
        }
        jdbc.sql("""
                update product set details = ?::jsonb, intake_revision = ?, status = 'MANAGER_REVIEW' where id = ?
                """).params(details.toString(), revision, p.id()).update();
        store.event(actor, p.id(), null, null, "INTAKE_SUBMITTED", revision, null, details);
        store.removeDraft(p.id(), "product:DRAFT");
    }

    private void intakeDecision(Actor actor, Product p, String action, JsonNode data, int revision) {
        boolean approved = action.equals("approve-intake");
        String note = data.path("note").asText().strip();
        require(approved || !note.isEmpty(), "Enter a reason for declining the proposal.");
        state(p.id(), approved ? "SCOPING" : "DECLINED");
        store.event(actor, p.id(), null, null, approved ? "INTAKE_APPROVED" : "INTAKE_DECLINED",
                revision, p.intakeRevision(), json.createObjectNode().put("note", note));
        store.removeDraft(p.id(), "product:MANAGER_REVIEW");
    }

    private void submitScoping(Actor actor, Product p, JsonNode data, int revision) {
        var selection = templates.classify(data);
        JsonNode inherited = p.inherited().path("assessments");
        Set<String> types = new LinkedHashSet<>(selection.types());
        inherited.fieldNames().forEachRemaining(types::add);
        var rules = json.valueToTree(selection.rules());
        jdbc.sql("update product set scope_answers = ?::jsonb, matched_rules = ?::jsonb where id = ?")
                .params(data.toString(), rules.toString(), p.id()).update();
        for (String type : types) {
            Templates.Form form = templates.form(type);
            JsonNode source = inherited.path(type);
            UUID sourceId = source.has("id") ? UUID.fromString(source.path("id").asText()) : null;
            UUID id = UUID.randomUUID();
            ObjectNode answers = templates.defaults(form, source.path("answers"));
            jdbc.sql("""
                    insert into assessment (id, product_id, type_id, template_version, status, answers, source_assessment_id)
                    values (?, ?, ?, ?, 'REQUESTER', ?::jsonb, ?)
                    """).params(id, p.id(), type, form.version(), answers.toString(), sourceId).update();
            for (String owner : form.owners()) {
                jdbc.sql("insert into owner_section values (?, ?, 'REQUESTER', null)").params(id, owner).update();
            }
            store.event(actor, p.id(), id, null, "ASSESSMENT_CREATED", revision, null,
                    json.createObjectNode().put("typeId", type).put("templateVersion", form.version()));
        }
        ObjectNode snapshot = json.createObjectNode();
        snapshot.set("answers", data);
        snapshot.set("matchingRules", rules);
        JsonNode questionnaire = templates.definition().path("scopingQuestionnaire");
        snapshot.put("templateId", questionnaire.path("id").asText())
                .put("templateVersion", questionnaire.path("version").asInt());
        store.event(actor, p.id(), null, null, "SCOPING_SUBMITTED", revision, null, snapshot);
        state(p.id(), types.isEmpty() ? "READY_FOR_LAUNCH" : "ASSESSMENTS");
        store.removeDraft(p.id(), "product:SCOPING");
    }

    private void launch(Actor actor, Product p, int revision) {
        state(p.id(), "LAUNCHED");
        store.event(actor, p.id(), null, null, "PRODUCT_LAUNCHED", revision, null, json.createObjectNode());
    }

    private void submitAssessment(Actor actor, Product p, Assessment a, List<Section> sections, JsonNode data,
                                  int revision, boolean resubmit) {
        Templates.Form form = templates.form(a.typeId());
        Set<String> editable = new LinkedHashSet<>(form.rows().keySet());
        if (resubmit) {
            JsonNode open = store.openChallenges(a.id(), sections, store.events(p.id()));
            editable.removeIf(row -> !open.has(row));
        }
        ObjectNode answers = templates.validateAnswers(form, data, editable, a.answers());
        jdbc.sql("update assessment set answers = ?::jsonb where id = ?")
                .params(answers.toString(), a.id()).update();
        for (Section section : sections) {
            if (resubmit && !section.status().equals("CHALLENGED")) {
                continue;
            }
            List<Templates.Row> rows = form.rows().values().stream()
                    .filter(row -> row.owner().equals(section.owner())).toList();
            boolean review = resubmit || rows.stream().anyMatch(row -> templates.requiresReview(row, answers));
            store.section(a.id(), section.owner(), review ? "PENDING" : "SKIPPED", review ? revision : null);
            if (review) {
                ObjectNode snapshot = json.createObjectNode();
                rows.forEach(row -> snapshot.set(row.id(), answers.path(row.id())));
                store.event(actor, p.id(), a.id(), section.owner(),
                        resubmit ? "SECTION_RESUBMITTED" : "SECTION_SUBMITTED", revision, null, snapshot);
            }
        }
        store.removeDraft(p.id(), draftKey(actor, p, a, sections));
        advanceOwners(actor, p, a, answers, revision);
    }

    private void approveSection(Actor actor, Product p, Assessment a, List<Section> sections, int revision) {
        Section section = sections.stream().filter(s -> s.owner().equals(actor.role())).findFirst().orElseThrow();
        store.section(a.id(), section.owner(), "APPROVED", null);
        store.event(actor, p.id(), a.id(), section.owner(), "SECTION_APPROVED",
                revision, section.submittedRevision(), json.createObjectNode());
        store.removeDraft(p.id(), draftKey(actor, p, a, sections));
        advanceOwners(actor, p, a, a.answers(), revision);
    }

    private void challenge(Actor actor, Product p, Assessment a, List<Section> sections, JsonNode data,
                           int revision, boolean manager) {
        JsonNode comments = data.path("comments");
        require(comments.isObject() && !comments.isEmpty(), "Select at least one row and provide feedback.");
        Templates.Form form = templates.form(a.typeId());
        Map<String, ObjectNode> feedback = new LinkedHashMap<>();
        comments.properties().forEach(entry -> {
            Templates.Row row = form.rows().get(entry.getKey());
            require(row != null, "The selected row is not on this assessment.");
            require(manager || row.owner().equals(actor.role()), "Select rows from your own section.");
            String comment = entry.getValue().asText().strip();
            require(entry.getValue().isTextual() && !comment.isEmpty() && comment.length() <= 5_000,
                    row.id() + " requires feedback.");
            feedback.computeIfAbsent(row.owner(), unused -> json.createObjectNode()).put(row.id(), comment);
        });
        String key = draftKey(actor, p, a, sections);
        for (var entry : feedback.entrySet()) {
            Section section = sections.stream().filter(s -> s.owner().equals(entry.getKey())).findFirst().orElseThrow();
            store.section(a.id(), section.owner(), "CHALLENGED", null);
            store.event(actor, p.id(), a.id(), section.owner(), manager ? "MANAGER_CHALLENGED" : "OWNER_CHALLENGED",
                    revision, manager ? a.submittedRevision() : section.submittedRevision(), entry.getValue());
        }
        store.removeDraft(p.id(), key);
        jdbc.sql("update assessment set status = 'OWNERS' where id = ?").param(a.id()).update();
    }

    private void advanceOwners(Actor actor, Product p, Assessment a, JsonNode answers, int revision) {
        boolean ready = store.sections(a.id()).stream().allMatch(s -> resolved(s.status()));
        if (ready) {
            jdbc.sql("update assessment set status = 'MANAGER', submitted_revision = ? where id = ?")
                    .params(revision, a.id()).update();
            store.event(actor, p.id(), a.id(), null, "ASSESSMENT_READY_FOR_MANAGER", revision, null, answers);
        } else {
            jdbc.sql("update assessment set status = 'OWNERS' where id = ?").param(a.id()).update();
        }
    }

    private void approveAssessment(Actor actor, Product p, Assessment a, int revision) {
        jdbc.sql("update assessment set status = 'APPROVED' where id = ?").param(a.id()).update();
        store.event(actor, p.id(), a.id(), null, "ASSESSMENT_APPROVED", revision, a.submittedRevision(),
                json.createObjectNode());
        store.removeDraft(p.id(), a.id() + ":" + actor.role() + ":" + a.submittedRevision());
        if (store.assessments(p.id()).stream().allMatch(assessment -> assessment.status().equals("APPROVED"))) {
            state(p.id(), "READY_FOR_LAUNCH");
        }
    }

    private static boolean resolved(String status) {
        return status.equals("APPROVED") || status.equals("SKIPPED");
    }

    private void requireVisible(Actor actor, Product product) {
        if (!actor.market().equals(product.market())) {
            throw missing();
        }
        if (!actor.business() && store.assessments(product.id()).stream().noneMatch(a -> assigned(actor, a))) {
            throw missing();
        }
    }

    private boolean assigned(Actor actor, Assessment assessment) {
        return store.sections(assessment.id()).stream().anyMatch(section ->
                section.owner().equals(actor.role()) && section.submittedRevision() != null);
    }

    private List<String> productActions(Actor actor, Product p) {
        if (actor.requester()) {
            return switch (p.status()) {
                case "DRAFT" -> List.of("submit-intake");
                case "SCOPING" -> List.of("submit-scoping");
                case "READY_FOR_LAUNCH" -> List.of("launch");
                default -> List.of();
            };
        }
        return actor.manager() && p.status().equals("MANAGER_REVIEW")
                ? List.of("approve-intake", "decline-intake") : List.of();
    }

    private List<String> assessmentActions(Actor actor, Assessment a, List<Section> sections) {
        if (actor.requester()) {
            if (a.status().equals("REQUESTER")) {
                return List.of("submit-assessment");
            }
            return sections.stream().anyMatch(s -> s.status().equals("CHALLENGED"))
                    ? List.of("resubmit-rows") : List.of();
        }
        if (actor.manager()) {
            return a.status().equals("MANAGER") ? List.of("approve-assessment", "challenge-assessment") : List.of();
        }
        return sections.stream().anyMatch(s -> s.owner().equals(actor.role()) && s.status().equals("PENDING"))
                ? List.of("approve-section", "challenge-section") : List.of();
    }

    private ProductView view(Actor actor, Product p) {
        requireVisible(actor, p);
        List<Event> events = store.events(p.id());
        List<AssessmentView> assessments = new ArrayList<>();
        for (Assessment a : store.assessments(p.id())) {
            if (actor.business() || assigned(actor, a)) {
                assessments.add(assessmentView(actor, p, a, events));
            }
        }
        List<Event> productEvents = actor.business()
                ? events.stream().filter(event -> event.assessmentId() == null).toList() : List.of();
        return new ProductView(p.id(), p.market(), p.parentId(), p.revision(), p.status(), displayDetails(p),
                actor.business() ? p.scopeAnswers() : json.createObjectNode(),
                actor.business() ? jdbc.sql("select matched_rules from product where id = ?")
                        .param(p.id()).query(String.class).optional().map(store::node).orElseThrow()
                        : json.createArrayNode(),
                productActions(actor, p), findDraft(actor, p, null, List.of()), assessments, productEvents,
                switch (p.status()) {
                    case "MANAGER_REVIEW" -> routes(p.market(), Set.of(MANAGER));
                    case "DRAFT", "SCOPING", "READY_FOR_LAUNCH" -> routes(p.market(), Set.of(REQUESTER));
                    default -> List.of();
                });
    }

    private AssessmentView assessmentView(Actor actor, Product p, Assessment a, List<Event> events) {
        List<Section> sections = store.sections(a.id());
        List<Event> history = events.stream().filter(event -> a.id().equals(event.assessmentId()))
                .filter(event -> actor.business() || actor.role().equals(event.owner())).toList();
        ObjectNode answers = templates.defaults(templates.form(a.typeId()), a.answers());
        if (!actor.business()) {
            answers.retain(templates.form(a.typeId()).rows().values().stream()
                    .filter(row -> row.owner().equals(actor.role())).map(Templates.Row::id).toList());
        }
        Set<String> next = new LinkedHashSet<>();
        if (a.status().equals("REQUESTER")) {
            next.add(REQUESTER);
        } else if (a.status().equals("MANAGER")) {
            next.add(MANAGER);
        }
        for (Section section : sections) {
            if (section.status().equals("PENDING")) {
                next.add(section.owner());
            } else if (section.status().equals("CHALLENGED")) {
                next.add(REQUESTER);
            }
        }
        return new AssessmentView(a.id(), a.typeId(), a.templateVersion(), a.status(), answers, sections,
                assessmentActions(actor, a, sections), store.openChallenges(a.id(), sections, history),
                findDraft(actor, p, a, sections), history, routes(p.market(), next),
                actor.business() ? null : actor.role(), a.sourceAssessmentId() != null);
    }

    private Draft findDraft(Actor actor, Product p, Assessment a, List<Section> sections) {
        String key = draftKey(actor, p, a, sections);
        return key == null ? null : store.draft(p.id(), key);
    }

    private List<Route> routes(String market, Set<String> roles) {
        return roles.stream().map(role -> new Route(role, market, store.members(market, role))).toList();
    }
}
