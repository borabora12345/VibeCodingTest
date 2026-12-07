package demo;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class RiskDesk {
    private static final Set<String> ROLES = Set.of("Requester", "Manager", "Data", "Compliance", "Risk", "Form owner", "Regional owner");
    private final JdbcTemplate db;
    private final ObjectMapper json;

    private final Questionnaires questionnaires;

    public RiskDesk(JdbcTemplate db, ObjectMapper json, Questionnaires questionnaires) {
        this.db = db;
        this.json = json;
        this.questionnaires = questionnaires;
        db.execute("create table if not exists proposals (id varchar(36) primary key, revision integer not null, payload text not null)");
        if (list().isEmpty()) {
            seed("Pocket Rewards", "A rewards program for everyday purchases.", "Netherlands", "CLASSIFICATION");
            seed("Everyday Wallet", "A digital wallet for subscriptions and everyday payments.", "United Kingdom", "MANAGER");
            seed("Travel Perks", "An app for travel offers and partner discounts.", "Netherlands", "LAUNCHED");
        }
    }

    public record Command(int revision, String action, String assessment, String row, String name,
                          String description, String country, Boolean personalData, Boolean payments,
                          Boolean applicable, String reason, String inherent, String rationale,
                          String controls, String impact, String residual, List<RowEdit> changes) {}
    public record RowEdit(String row, Boolean applicable, String reason, String inherent, String rationale,
                          String controls, String impact, String residual) {}
    public record Event(String action, String actor, Instant at, String detail, RiskResponse response) {}
    public record RiskResponse(String assessment, String risk, boolean applicable, String reason,
                               String inherent, String rationale, String controls, String impact, String residual) {}
    public record Classification(boolean personalData, boolean payments, String ruleVersion) {}

    public static class Proposal {
        public String id, name, description, country, stage;
        public int revision;
        public Instant created;
        public Classification classification;
        public List<Assessment> assessments = new ArrayList<>();
        public List<Event> history = new ArrayList<>();
    }

    public static class Assessment {
        public String id, name, status = "DRAFT";
        public Integer questionnaireVersion;
        public List<RiskRow> rows;
        public List<String> route;
        public int step;
        public String returnReason;
    }

    public static class RiskRow {
        public String id, title, owner, status = "DRAFT", reason, inherent, rationale, controls, impact, residual, challenge;
        public String description;
        public Boolean applicable = true;

        public RiskRow() {}
        RiskRow(Questionnaires.Question question) {
            id = question.id();
            title = question.title();
            owner = question.owner();
            description = question.description();
            var defaults = question.defaults();
            applicable = defaults.applicable();
            if (applicable) {
                inherent = defaults.inherent();
                rationale = defaults.rationale();
                controls = defaults.controls();
                impact = defaults.impact();
                residual = defaults.residual();
            } else {
                reason = defaults.reason();
            }
        }
    }

    @GetMapping("/proposals")
    public List<Proposal> list() {
        return db.query("select payload from proposals", (row, index) -> decode(row.getString(1)))
                 .stream().sorted((a, b) -> b.created.compareTo(a.created)).toList();
    }

    @PostMapping("/proposals")
    public Proposal create(@RequestHeader("X-Demo-Role") String actor, @RequestBody Command command) {
        requireRole(actor, "Requester");
        validateIntake(command);
        Proposal proposal = newProposal(command.name(), command.description(), command.country(), "MANAGER");
        log(proposal, "Proposal submitted", actor, null);
        insert(proposal);
        return proposal;
    }

    @PostMapping("/proposals/{id}/actions")
    public Proposal action(@PathVariable String id, @RequestHeader("X-Demo-Role") String actor,
                           @RequestBody Command command) {
        allowed(ROLES.contains(actor), "Unknown demo role");
        List<Proposal> matches = db.query("select payload from proposals where id = ?",
                                         (row, index) -> decode(row.getString(1)), id);
        if (matches.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Proposal not found");
        Proposal proposal = matches.getFirst();
        if (proposal.revision != command.revision()) throw conflict();
        required(command.action(), "Action");
        switch (command.action()) {
            case "manager-approve", "manager-return" -> reviewProposal(proposal, actor, command);
            case "resubmit" -> {
                requireRole(actor, "Requester");
                state(proposal.stage.equals("RETURNED"), "Proposal was not returned");
                validateIntake(command);
                proposal.name = command.name().strip();
                proposal.description = command.description().strip();
                proposal.country = command.country();
                proposal.stage = "MANAGER";
                log(proposal, "Proposal resubmitted", actor, null);
            }
            case "classify" -> classify(proposal, actor, command);
            case "launch" -> {
                requireRole(actor, "Requester");
                state(proposal.stage.equals("READY") && proposal.classification != null &&
                      proposal.assessments.stream().allMatch(item -> item.status.equals("APPROVED")),
                      "Launch approvals are incomplete");
                proposal.stage = "LAUNCHED";
                log(proposal, "Product launch recorded", actor, null);
            }
            case "save-row", "save-assessment", "submit-assessment", "approve-row", "challenge-row",
                 "approve-assessment", "return-assessment" -> updateAssessment(proposal, actor, command);
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown action");
        }
        proposal.revision++;
        int updated = db.update("update proposals set payload = ?, revision = ? where id = ? and revision = ?",
                                encode(proposal), proposal.revision, id, command.revision());
        if (updated != 1) throw conflict();
        return proposal;
    }

    private void reviewProposal(Proposal proposal, String actor, Command command) {
        requireRole(actor, "Manager");
        state(proposal.stage.equals("MANAGER"), "Proposal is not awaiting manager review");
        boolean approve = command.action().equals("manager-approve");
        if (!approve) required(command.reason(), "Return reason");
        proposal.stage = approve ? "CLASSIFICATION" : "RETURNED";
        log(proposal, approve ? "Proposal approved" : "Proposal returned", actor, approve ? null : command.reason());
    }

    private void classify(Proposal proposal, String actor, Command command) {
        requireRole(actor, "Requester");
        state(proposal.stage.equals("CLASSIFICATION"), "Classification is not available");
        state(command.personalData() != null && command.payments() != null, "Answer both classification questions");
        proposal.classification = new Classification(command.personalData(), command.payments(), "catalog-v2");
        for (var active : questionnaires.matching(command.personalData(), command.payments())) {
            proposal.assessments.add(assessment(active, proposal.country));
        }
        proposal.stage = proposal.assessments.isEmpty() ? "READY" : "ASSESSMENTS";
        log(proposal, "Classification completed", actor, proposal.assessments.size() + " assessment(s) required");
    }

    private Assessment assessment(Questionnaires.Active active, String country) {
        Assessment assessment = new Assessment();
        assessment.id = active.id();
        assessment.name = active.version().name();
        assessment.questionnaireVersion = active.version().number();
        assessment.rows = active.version().questions().stream().map(RiskRow::new).toList();
        assessment.route = country.equals("United Kingdom") && active.version().trigger().equals("PAYMENTS")
            ? List.of("Manager", "Regional owner", "Form owner") : List.of("Manager", "Form owner");
        return assessment;
    }

    private void updateAssessment(Proposal proposal, String actor, Command command) {
        state(proposal.stage.equals("ASSESSMENTS"), "Assessments are closed");
        Assessment assessment = proposal.assessments.stream().filter(item -> item.id.equals(command.assessment()))
            .findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Assessment not found"));
        switch (command.action()) {
            case "save-row" -> {
                requireRole(actor, "Requester");
                RiskRow row = row(assessment, command.row());
                state(Set.of("DRAFT", "CHALLENGED").contains(row.status), "This response is locked");
                boolean challenged = row.status.equals("CHALLENGED");
                if (challenged) required(command.reason(), "Response to challenge");
                applyResponse(row, new RowEdit(command.row(), command.applicable(), null, command.inherent(),
                    command.rationale(), command.controls(), command.impact(), command.residual()));
                validateResponse(row);
                if (challenged) row.status = "PENDING";
                logResponse(proposal, assessment, row, actor, challenged ? command.reason().strip() : null);
            }
            case "save-assessment", "submit-assessment" -> {
                requireRole(actor, "Requester");
                state(assessment.status.equals("DRAFT"), "Assessment already submitted");
                var changed = new HashSet<String>();
                for (RowEdit edit : command.changes() == null ? List.<RowEdit>of() : command.changes()) {
                    state(edit != null && changed.add(edit.row()), "Submit each changed risk only once");
                    RiskRow row = row(assessment, edit.row());
                    state(row.status.equals("DRAFT"), "This response is locked");
                    applyResponse(row, edit);
                    logResponse(proposal, assessment, row, actor, null);
                }
                if (command.action().equals("submit-assessment")) {
                    assessment.rows.forEach(this::validateResponse);
                    assessment.rows.forEach(item -> item.status = "PENDING");
                    assessment.status = "ROW_REVIEW";
                    log(proposal, "Assessment submitted", actor, assessment.name);
                }
            }
            case "approve-row", "challenge-row" -> {
                RiskRow row = row(assessment, command.row());
                requireRole(actor, row.owner);
                state(assessment.status.equals("ROW_REVIEW") && row.status.equals("PENDING"), "Risk is not awaiting review");
                boolean approve = command.action().equals("approve-row");
                if (!approve) row.challenge = required(command.reason(), "Challenge");
                row.status = approve ? "APPROVED" : "CHALLENGED";
                log(proposal, approve ? "Risk approved" : "Risk challenged", actor,
                    approve ? row.title : row.title + " · " + row.challenge);
                if (assessment.rows.stream().allMatch(item -> item.status.equals("APPROVED"))) {
                    assessment.status = "APPROVAL";
                }
            }
            case "approve-assessment", "return-assessment" -> {
                state(assessment.status.equals("APPROVAL"), "Assessment is not awaiting approval");
                requireRole(actor, assessment.route.get(assessment.step));
                if (command.action().equals("return-assessment")) {
                    assessment.returnReason = required(command.reason(), "Return reason");
                    assessment.step = 0;
                    assessment.status = "DRAFT";
                    assessment.rows.forEach(item -> item.status = "DRAFT");
                    log(proposal, "Assessment returned", actor, assessment.name + " · " + assessment.returnReason);
                } else {
                    assessment.step++;
                    log(proposal, "Assessment approval recorded", actor, assessment.name);
                    if (assessment.step == assessment.route.size()) assessment.status = "APPROVED";
                    if (proposal.assessments.stream().allMatch(item -> item.status.equals("APPROVED"))) proposal.stage = "READY";
                }
            }
        }
    }

    private RiskRow row(Assessment assessment, String id) {
        return assessment.rows.stream().filter(item -> item.id.equals(id)).findFirst()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Risk row not found"));
    }

    private void logResponse(Proposal proposal, Assessment assessment, RiskRow row, String actor, String response) {
        var snapshot = new RiskResponse(assessment.id, row.id, row.applicable, row.reason,
            row.inherent, row.rationale, row.controls, row.impact, row.residual);
        String detail = response == null ? row.title : row.title + " · " + response;
        proposal.history.add(new Event(response == null ? "Risk response saved" : "Risk response resubmitted",
            actor, Instant.now(), detail, snapshot));
    }

    private void applyResponse(RiskRow row, RowEdit edit) {
        state(edit.applicable() != null, row.title + ": select applicability");
        row.applicable = edit.applicable();
        if (row.applicable) {
            row.inherent = rating(edit.inherent(), row.title);
            row.residual = rating(edit.residual(), row.title);
            row.rationale = optional(edit.rationale());
            row.controls = optional(edit.controls());
            row.impact = optional(edit.impact());
            row.reason = null;
            validateOrder(row);
        } else {
            row.reason = optional(edit.reason() == null ? edit.rationale() : edit.reason());
            row.inherent = row.residual = row.rationale = row.controls = row.impact = null;
        }
    }

    private void validateResponse(RiskRow row) {
        if (Boolean.TRUE.equals(row.applicable)) {
            required(row.inherent, row.title + ": inherent risk");
            required(row.rationale, row.title + ": inherent risk rationale");
            required(row.controls, row.title + ": existing controls");
            required(row.impact, row.title + ": control rationale");
            required(row.residual, row.title + ": residual risk");
            validateOrder(row);
        } else {
            required(row.reason, row.title + ": applicability rationale");
        }
    }

    private void validateOrder(RiskRow row) {
        if (row.inherent != null && row.residual != null) {
            state(Questionnaires.LEVELS.indexOf(row.residual) <= Questionnaires.LEVELS.indexOf(row.inherent),
                row.title + ": residual risk must be at or below inherent risk");
        }
    }

    private static String rating(String value, String title) {
        String result = optional(value);
        state(result == null || Questionnaires.LEVELS.contains(result), title + ": invalid risk rating");
        return result;
    }

    private static String optional(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    private void validateIntake(Command command) {
        state(required(command.name(), "Product name").length() <= 100, "Product name is limited to 100 characters");
        state(required(command.description(), "Product description").length() <= 1000, "Description is limited to 1000 characters");
        state(List.of("Netherlands", "United Kingdom").contains(required(command.country(), "Country")), "Unsupported country");
    }

    private static void log(Proposal proposal, String action, String actor, String detail) {
        proposal.history.add(new Event(action, actor, Instant.now(), detail, null));
    }

    private Proposal newProposal(String name, String description, String country, String stage) {
        Proposal proposal = new Proposal();
        proposal.id = UUID.randomUUID().toString();
        proposal.name = name.strip();
        proposal.description = description.strip();
        proposal.country = country;
        proposal.stage = stage;
        proposal.created = Instant.now();
        return proposal;
    }

    private void seed(String name, String description, String country, String stage) {
        Proposal proposal = newProposal(name, description, country, "MANAGER");
        log(proposal, "Proposal submitted", "Requester", null);
        if (!stage.equals("MANAGER")) {
            proposal.stage = "CLASSIFICATION";
            log(proposal, "Proposal approved", "Manager", null);
        }
        if (stage.equals("LAUNCHED")) {
            proposal.classification = new Classification(false, false, "demo-v1");
            proposal.stage = stage;
            log(proposal, "Classification completed", "Requester", "0 assessment(s) required");
            log(proposal, "Product launch recorded", "Requester", null);
        }
        insert(proposal);
    }

    private void insert(Proposal proposal) {
        db.update("insert into proposals (id, revision, payload) values (?, ?, ?)", proposal.id, proposal.revision, encode(proposal));
    }

    private String encode(Proposal proposal) {
        try {
            return json.writeValueAsString(proposal);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Cannot save proposal", e);
        }
    }

    private Proposal decode(String value) {
        try {
            return json.readValue(value, Proposal.class);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Cannot read proposal", e);
        }
    }

    private static String required(String value, String field) {
        state(value != null && !value.isBlank(), field + " is required");
        return value.strip();
    }

    private static void requireRole(String actor, String role) {
        allowed(role.equals(actor), "This action requires the " + role + " role");
    }

    private static void allowed(boolean condition, String message) {
        if (!condition) throw new ResponseStatusException(HttpStatus.FORBIDDEN, message);
    }

    private static void state(boolean condition, String message) {
        if (!condition) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    private static ResponseStatusException conflict() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "This proposal changed. Reload and try again.");
    }
}
