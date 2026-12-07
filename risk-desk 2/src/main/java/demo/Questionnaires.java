package demo;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/api/questionnaires")
public class Questionnaires {
    static final List<String> LEVELS = List.of("Low", "Medium", "High", "Critical");
    private static final Set<String> OWNERS = Set.of("Data", "Compliance", "Risk");
    private static final Set<String> TRIGGERS = Set.of("PERSONAL_DATA", "PAYMENTS");
    private final JdbcTemplate db;
    private final ObjectMapper json;

    public record Defaults(boolean applicable, String inherent, String rationale, String controls,
                           String impact, String residual, String reason) {}
    public record Question(String id, String title, String description, String owner, Defaults defaults) {}
    public record Version(int number, String name, String trigger, List<Question> questions, Instant publishedAt) {}
    public record Questionnaire(String id, int revision, Version draft, List<Version> versions) {
        Version latest() {
            return versions.isEmpty() ? null : versions.getLast();
        }
    }
    public record Edit(int revision, boolean publish, Version draft) {}
    public record Active(String id, Version version) {}

    public Questionnaires(JdbcTemplate db, ObjectMapper json) throws IOException {
        this.db = db;
        this.json = json;
        db.execute("create table if not exists questionnaires (id varchar(36) primary key, revision integer not null, payload text not null)");
        try (var seed = new ClassPathResource("questionnaires.json").getInputStream()) {
            List<Questionnaire> fixtures = json.readValue(seed, new TypeReference<>() {});
            for (Questionnaire fixture : fixtures) {
                if (db.queryForObject("select count(*) from questionnaires where id = ?", Integer.class, fixture.id()) == 0) {
                    Version version = validated(fixture.latest(), 1, fixture.latest().publishedAt());
                    insert(new Questionnaire(fixture.id(), 0, null, List.of(version)));
                }
            }
        }
    }

    @GetMapping
    public List<Questionnaire> list(@RequestHeader("X-Demo-Role") String actor) {
        requireOwner(actor);
        return catalog();
    }

    @PostMapping
    public Questionnaire create(@RequestHeader("X-Demo-Role") String actor, @RequestBody Edit edit) {
        requireOwner(actor);
        Questionnaire template = apply(new Questionnaire(UUID.randomUUID().toString(), 0, null, List.of()), edit);
        insert(template);
        return template;
    }

    @PutMapping("/{id}")
    public Questionnaire edit(@RequestHeader("X-Demo-Role") String actor, @PathVariable String id,
                              @RequestBody Edit edit) {
        requireOwner(actor);
        Questionnaire existing = db.query("select payload from questionnaires where id = ?",
            (row, index) -> decode(row.getString(1)), id).stream().findFirst()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Questionnaire not found"));
        if (existing.revision() != edit.revision()) throw conflict();
        Questionnaire template = apply(existing, edit);
        if (db.update("update questionnaires set revision = ?, payload = ? where id = ? and revision = ?",
            template.revision(), encode(template), id, edit.revision()) != 1) throw conflict();
        return template;
    }

    List<Active> matching(boolean personalData, boolean payments) {
        return catalog().stream().filter(template -> template.latest() != null)
            .map(template -> new Active(template.id(), template.latest()))
            .filter(active -> switch (active.version().trigger()) {
                case "PERSONAL_DATA" -> personalData;
                case "PAYMENTS" -> payments;
                default -> false;
            }).toList();
    }

    private List<Questionnaire> catalog() {
        return db.query("select payload from questionnaires order by id", (row, index) -> decode(row.getString(1)));
    }

    private Questionnaire apply(Questionnaire existing, Edit edit) {
        int next = existing.versions().size() + 1;
        Version draft = validated(edit.draft(), next, edit.publish() ? Instant.now() : null);
        var versions = new ArrayList<>(existing.versions());
        if (edit.publish()) versions.add(draft);
        return new Questionnaire(existing.id(), existing.revision() + 1, edit.publish() ? null : draft, List.copyOf(versions));
    }

    private Version validated(Version version, int number, Instant publishedAt) {
        check(version != null, "Supply the questionnaire content");
        String name = required(version.name(), "Questionnaire name", 120);
        check(version.trigger() != null && TRIGGERS.contains(version.trigger()), "Select a classification trigger");
        check(version.questions() != null && version.questions().size() <= 100, "A questionnaire supports up to 100 risk rows");
        check(publishedAt == null || !version.questions().isEmpty(), "Add at least one risk before publishing");
        var ids = new HashSet<String>();
        var questions = new ArrayList<Question>();
        for (Question row : version.questions()) {
            check(row != null, "Risk rows must be objects");
            String id = required(row.id(), "Risk row ID", 80);
            check(ids.add(id), "Duplicate risk row ID");
            String title = publishedAt == null ? draftText(row.title(), 140) : required(row.title(), "Risk title", 140);
            String description = publishedAt == null ? draftText(row.description(), 1600)
                : required(row.description(), title + " description", 1600);
            check(row.owner() != null && OWNERS.contains(row.owner()), title + " needs a valid risk owner");
            Defaults defaults = row.defaults();
            check(defaults != null, title + " needs default applicability");
            String inherent = rating(defaults.inherent(), title);
            String residual = rating(defaults.residual(), title);
            check(inherent == null || residual == null || LEVELS.indexOf(residual) <= LEVELS.indexOf(inherent),
                title + " default residual risk must be at or below default inherent risk");
            questions.add(new Question(id, title, description, row.owner(), new Defaults(defaults.applicable(),
                inherent, text(defaults.rationale(), 4000), text(defaults.controls(), 4000),
                text(defaults.impact(), 4000), residual, text(defaults.reason(), 4000))));
        }
        return new Version(number, name, version.trigger(), List.copyOf(questions), publishedAt);
    }

    private static String rating(String value, String title) {
        String result = text(value, 16);
        check(result == null || LEVELS.contains(result), title + " has an invalid default rating");
        return result;
    }

    private static String required(String value, String label, int max) {
        String result = text(value, max);
        check(result != null, label + " is required");
        return result;
    }

    private static String draftText(String value, int max) {
        String result = text(value, max);
        return result == null ? "" : result;
    }

    private static String text(String value, int max) {
        if (value == null || value.isBlank()) return null;
        String cleaned = value.strip();
        check(cleaned.length() <= max, "Text cannot exceed " + max + " characters");
        return cleaned;
    }

    private void insert(Questionnaire value) {
        db.update("insert into questionnaires (id, revision, payload) values (?, ?, ?)", value.id(), value.revision(), encode(value));
    }

    private String encode(Questionnaire value) {
        try {
            return json.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Cannot save questionnaire", e);
        }
    }

    private Questionnaire decode(String value) {
        try {
            return json.readValue(value, Questionnaire.class);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Cannot read questionnaire", e);
        }
    }

    private static void requireOwner(String actor) {
        if (!"Form owner".equals(actor)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the Form owner can manage questionnaires");
        }
    }

    private static void check(boolean valid, String message) {
        if (!valid) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    private static ResponseStatusException conflict() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "This questionnaire changed. Reload the library before editing again.");
    }
}
