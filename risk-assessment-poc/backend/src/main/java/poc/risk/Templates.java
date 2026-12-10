package poc.risk;

import static poc.risk.ApiErrors.invalid;
import static poc.risk.ApiErrors.require;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

@Component
class Templates {
    private final ObjectMapper json;
    private final JsonNode config;
    private final Map<String, Form> forms = new LinkedHashMap<>();
    private final List<String> ratings = new ArrayList<>();
    private final Set<String> responseFields = new HashSet<>();

    record Row(String id, String owner, String name, boolean defaultApplicable, String defaultRating) {}
    record Form(String id, int version, Map<String, Row> rows, List<String> owners) {}
    record Selection(Set<String> types, List<String> rules) {}

    Templates(ObjectMapper json) throws IOException {
        this.json = json;
        try (var stream = new ClassPathResource("templates/global-questionnaires.json").getInputStream()) {
            config = json.readTree(stream);
        }
        Set<String> owners = new HashSet<>();
        config.path("riskRowOwnerFunctions").forEach(value -> owners.add(value.asText()));
        config.at("/assessmentResponseTemplate/riskRatingOrder").forEach(value -> ratings.add(value.asText()));
        for (JsonNode field : config.at("/assessmentResponseTemplate/fields")) {
            String id = field.path("id").asText();
            responseFields.add(id.equals("applicability") ? "applicable" : id);
        }
        for (JsonNode definition : config.path("riskAssessments")) {
            Map<String, Row> rows = new LinkedHashMap<>();
            Set<String> formOwners = new LinkedHashSet<>();
            for (JsonNode rowNode : definition.path("rows")) {
                Row row = new Row(rowNode.path("id").asText(), rowNode.path("ownerFunction").asText(),
                        rowNode.path("name").asText(), rowNode.path("defaultApplicable").asBoolean(),
                        rowNode.path("defaultInherentRiskLevel").asText());
                require(owners.contains(row.owner()) && ratings.contains(row.defaultRating())
                                && rows.putIfAbsent(row.id(), row) == null,
                        "Invalid risk template row " + row.id());
                formOwners.add(row.owner());
            }
            String id = definition.path("id").asText();
            require(forms.putIfAbsent(id, new Form(id, definition.path("version").asInt(),
                    rows, List.copyOf(formOwners))) == null, "Duplicate assessment type " + id);
        }
        for (JsonNode rule : config.at("/scopingQuestionnaire/assessmentTriggers")) {
            require(forms.containsKey(rule.path("assessmentTypeId").asText()), "Unknown assessment type in rule");
        }
    }

    JsonNode definition() {
        return config;
    }

    Form form(String type) {
        Form form = forms.get(type);
        if (form == null) {
            throw invalid("Unknown assessment type.");
        }
        return form;
    }

    Selection classify(JsonNode answers) {
        require(answers.isObject(), "Provide scoping answers.");
        Map<String, Set<String>> values = new LinkedHashMap<>();
        for (JsonNode question : config.at("/scopingQuestionnaire/questions")) {
            String id = question.path("id").asText();
            String prompt = question.path("prompt").asText();
            JsonNode choices = config.path("categorySets").path(question.path("categorySet").asText());
            JsonNode answer = answers.path(id);
            Set<String> selected = new LinkedHashSet<>();
            if (question.path("type").asText().equals("multipleChoice")) {
                require(answer.isArray(), "Choose options for " + prompt);
                for (JsonNode option : answer) {
                    require(option.isTextual() && selected.add(option.asText()), "Invalid answer for " + prompt);
                }
                for (JsonNode exclusive : question.path("exclusiveOptions")) {
                    require(!selected.contains(exclusive.asText()) || selected.size() == 1,
                            "Choose '" + choices.path(exclusive.asText()).asText() + "' on its own.");
                }
            } else {
                require(answer.isTextual(), "Choose an answer for " + prompt);
                selected.add(answer.asText());
            }
            require(!selected.isEmpty() && selected.stream().allMatch(choices::has),
                    "Choose a listed answer for " + prompt);
            values.put(id, selected);
        }
        require(answers.size() == values.size(), "Unexpected scoping question.");
        Set<String> types = new LinkedHashSet<>();
        List<String> rules = new ArrayList<>();
        for (JsonNode rule : config.at("/scopingQuestionnaire/assessmentTriggers")) {
            Set<String> selected = values.get(rule.path("questionId").asText());
            for (JsonNode choice : rule.path("anyOf")) {
                if (selected.contains(choice.asText())) {
                    types.add(rule.path("assessmentTypeId").asText());
                    rules.add(rule.path("id").asText());
                    break;
                }
            }
        }
        return new Selection(types, rules);
    }

    ObjectNode defaults(Form form, JsonNode inherited) {
        ObjectNode result = json.createObjectNode();
        for (Row row : form.rows().values()) {
            if (inherited.path(row.id()).isObject()) {
                ObjectNode answer = inherited.path(row.id()).deepCopy();
                result.set(row.id(), answer.retain(responseFields));
            } else {
                result.putObject(row.id()).put("applicable", row.defaultApplicable())
                        .put("inherentRating", row.defaultRating());
            }
        }
        return result;
    }

    ObjectNode validateAnswers(Form form, JsonNode input, Set<String> editable, ObjectNode existing) {
        require(input.isObject(), "Provide assessment row answers.");
        ObjectNode result = existing.deepCopy();
        input.fieldNames().forEachRemaining(id -> require(editable.contains(id), "Row " + id + " is not editable."));
        for (String id : editable) {
            Row row = form.rows().get(id);
            JsonNode entry = input.path(id);
            require(entry.isObject() && entry.path("applicable").isBoolean(),
                    "Set applicability for " + id + " " + row.name() + ".");
            ObjectNode cleaned = json.createObjectNode().put("applicable", entry.path("applicable").asBoolean());
            if (cleaned.path("applicable").asBoolean()) {
                String inherent = entry.path("inherentRating").asText();
                String residual = entry.path("residualRating").asText();
                JsonNode controlsField = entry.path("existingControls");
                require(!entry.hasNonNull("existingControls") || controlsField.isTextual(),
                        id + " existing controls and mitigations must be text.");
                String controls = controlsField.asText("").strip();
                JsonNode rationaleField = entry.path("inherentRationale");
                String rationale = rationaleField.asText("").strip();
                require(ratings.contains(inherent), id + " requires an inherent risk rating.");
                require(rationaleField.isTextual() && !rationale.isEmpty(), id + " requires an inherent risk rationale.");
                require(ratings.contains(residual), id + " requires a residual risk rating.");
                require(ratings.indexOf(residual) <= ratings.indexOf(inherent),
                        id + " residual risk must not exceed inherent risk.");
                require(!controls.isEmpty() || residual.equals(inherent),
                        id + " ratings must be equal if no controls or mitigations are entered.");
                cleaned.put("inherentRating", inherent).put("inherentRationale", rationale)
                        .put("existingControls", controls).put("residualRating", residual);
            } else {
                JsonNode rationale = entry.path("optOutRationale");
                require(!row.defaultApplicable() || (rationale.isTextual() && !rationale.asText().isBlank()),
                        id + " requires an opt-out rationale.");
                cleaned.put("optOutRationale", rationale.isTextual() ? rationale.asText().strip() : "");
            }
            result.set(id, cleaned);
        }
        return result;
    }

    boolean requiresReview(Row row, JsonNode answers) {
        return row.defaultApplicable() || answers.path(row.id()).path("applicable").asBoolean();
    }
}
