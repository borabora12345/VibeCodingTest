package poc.risk;

import static poc.risk.ApiErrors.missing;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class WorkflowStore {
    private final JdbcClient jdbc;
    private final ObjectMapper json;

    record Actor(String username, String name, String market, String role) {
        static final String REQUESTER = "business-group-requester";
        static final String MANAGER = "business-group-manager";
        boolean requester() { return REQUESTER.equals(role); }
        boolean manager() { return MANAGER.equals(role); }
        boolean business() { return requester() || manager(); }
    }

    record Product(UUID id, String market, UUID parentId, String requester, String status, int revision,
                   ObjectNode details, ObjectNode scopeAnswers, ObjectNode inherited, Integer intakeRevision,
                   OffsetDateTime updatedAt) {}

    record Assessment(UUID id, UUID productId, String typeId, int templateVersion, String status,
                      ObjectNode answers, UUID sourceAssessmentId, Integer submittedRevision) {}

    record Section(String owner, String status, Integer submittedRevision) {}
    record Draft(int revision, JsonNode contents, String updatedBy, OffsetDateTime updatedAt) {}
    record Event(long id, UUID assessmentId, String owner, String type, String actor, String actorRole,
                 int revision, Integer reviewedRevision, JsonNode payload, OffsetDateTime timestamp) {}

    WorkflowStore(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    Actor actor(String username) {
        return jdbc.sql("select * from app_user where username = ?").param(username)
                .query((rs, i) -> new Actor(rs.getString("username"), rs.getString("display_name"),
                        rs.getString("market"), rs.getString("role"))).optional().orElseThrow(ApiErrors::missing);
    }

    List<Actor> members(String market, String role) {
        return jdbc.sql("select username, display_name from app_user where market = ? and role = ? order by username limit 5")
                .params(market, role).query((rs, i) -> new Actor(rs.getString(1), rs.getString(2), market, role)).list();
    }

    Product product(UUID id, boolean lock) {
        String sql = "select * from product where id = ?" + (lock ? " for update" : "");
        return jdbc.sql(sql).param(id).query(this::readProduct).optional().orElseThrow(ApiErrors::missing);
    }

    List<Product> products(Actor actor) {
        if (actor.business()) {
            return jdbc.sql("select * from product where market = ? order by updated_at desc")
                    .param(actor.market()).query(this::readProduct).list();
        }
        return jdbc.sql("""
                select p.* from product p where p.market = ? and exists (
                    select 1 from assessment a join owner_section s on s.assessment_id = a.id
                    where a.product_id = p.id and s.owner_role = ? and s.submitted_revision is not null
                ) order by p.updated_at desc
                """).params(actor.market(), actor.role()).query(this::readProduct).list();
    }

    List<Product> launchedParents() {
        return jdbc.sql("select * from product where market = 'GLOBAL' and status = 'LAUNCHED' order by updated_at desc")
                .query(this::readProduct).list();
    }

    private Product readProduct(ResultSet rs, int ignored) throws SQLException {
        return new Product(rs.getObject("id", UUID.class), rs.getString("market"),
                rs.getObject("parent_id", UUID.class), rs.getString("requester"), rs.getString("status"),
                rs.getInt("revision"), object(rs.getString("details")), object(rs.getString("scope_answers")),
                object(rs.getString("inherited")), rs.getObject("intake_revision", Integer.class),
                rs.getObject("updated_at", OffsetDateTime.class));
    }

    List<Assessment> assessments(UUID productId) {
        return jdbc.sql("select * from assessment where product_id = ? order by type_id")
                .param(productId).query(this::readAssessment).list();
    }

    Assessment assessment(UUID productId, UUID id) {
        if (id == null) {
            throw missing();
        }
        return jdbc.sql("select * from assessment where product_id = ? and id = ?").params(productId, id)
                .query(this::readAssessment).optional().orElseThrow(ApiErrors::missing);
    }

    private Assessment readAssessment(ResultSet rs, int ignored) throws SQLException {
        return new Assessment(rs.getObject("id", UUID.class), rs.getObject("product_id", UUID.class),
                rs.getString("type_id"), rs.getInt("template_version"), rs.getString("status"),
                object(rs.getString("answers")), rs.getObject("source_assessment_id", UUID.class),
                rs.getObject("submitted_revision", Integer.class));
    }

    List<Section> sections(UUID assessmentId) {
        return jdbc.sql("select * from owner_section where assessment_id = ? order by owner_role")
                .param(assessmentId).query((rs, i) -> new Section(rs.getString("owner_role"),
                        rs.getString("status"), rs.getObject("submitted_revision", Integer.class))).list();
    }

    void section(UUID assessment, String owner, String status, Integer reviewed) {
        jdbc.sql("""
                update owner_section set status = ?, submitted_revision = coalesce(?, submitted_revision)
                where assessment_id = ? and owner_role = ?
                """).params(status, reviewed, assessment, owner).update();
    }

    void event(Actor actor, UUID product, UUID assessment, String owner, String type,
               int revision, Integer reviewedRevision, JsonNode payload) {
        jdbc.sql("""
                insert into workflow_event (product_id, assessment_id, owner_role, event_type, actor,
                    actor_role, revision, reviewed_revision, payload)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb)
                """).params(product, assessment, owner, type, actor.username(), actor.role(),
                        revision, reviewedRevision, payload.toString()).update();
    }

    List<Event> events(UUID product) {
        return jdbc.sql("select * from workflow_event where product_id = ? order by id desc")
                .param(product).query((rs, i) -> new Event(rs.getLong("id"),
                        rs.getObject("assessment_id", UUID.class), rs.getString("owner_role"),
                        rs.getString("event_type"), rs.getString("actor"), rs.getString("actor_role"),
                        rs.getInt("revision"), rs.getObject("reviewed_revision", Integer.class),
                        node(rs.getString("payload")), rs.getObject("occurred_at", OffsetDateTime.class))).list();
    }

    ObjectNode openChallenges(UUID assessmentId, List<Section> sections, List<Event> events) {
        ObjectNode result = json.createObjectNode();
        for (Section section : sections) {
            if (section.status().equals("CHALLENGED")) {
                events.stream().filter(event -> assessmentId.equals(event.assessmentId())
                                && section.owner().equals(event.owner())
                                && (event.type().equals("OWNER_CHALLENGED") || event.type().equals("MANAGER_CHALLENGED")))
                        .findFirst().ifPresent(event -> result.setAll((ObjectNode) event.payload()));
            }
        }
        return result;
    }

    Draft draft(UUID product, String key) {
        return jdbc.sql("select * from shared_draft where product_id = ? and work_key = ?")
                .params(product, key).query((rs, i) -> new Draft(rs.getInt("revision"),
                        node(rs.getString("contents")), rs.getString("updated_by"),
                        rs.getObject("updated_at", OffsetDateTime.class))).optional().orElse(null);
    }

    void removeDraft(UUID product, String key) {
        jdbc.sql("delete from shared_draft where product_id = ? and work_key = ?").params(product, key).update();
    }

    ObjectNode object(String value) {
        return (ObjectNode) node(value);
    }

    JsonNode node(String value) {
        try {
            return json.readTree(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Invalid stored JSON", e);
        }
    }
}
