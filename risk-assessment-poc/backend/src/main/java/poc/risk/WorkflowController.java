package poc.risk;

import com.fasterxml.jackson.databind.JsonNode;
import java.security.Principal;
import java.util.List;
import java.util.UUID;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
class WorkflowController {
    private final Workflow workflow;
    private final WorkflowStore store;
    private final Templates templates;

    WorkflowController(Workflow workflow, WorkflowStore store, Templates templates) {
        this.workflow = workflow;
        this.store = store;
        this.templates = templates;
    }

    @GetMapping("/csrf")
    CsrfToken csrf(CsrfToken token) {
        return token;
    }

    @GetMapping("/me")
    WorkflowStore.Actor me(Principal principal) {
        return store.actor(principal.getName());
    }

    @GetMapping("/templates")
    JsonNode template() {
        return templates.definition();
    }

    @GetMapping("/products")
    List<Workflow.Summary> products(Principal principal) {
        return workflow.products(me(principal));
    }

    @GetMapping("/parents")
    List<Workflow.Summary> parents(Principal principal) {
        return workflow.parents(me(principal));
    }

    @PostMapping("/products")
    Workflow.ProductView create(Principal principal, @RequestBody Workflow.Create request) {
        return workflow.create(me(principal), request);
    }

    @GetMapping("/products/{id}")
    Workflow.ProductView product(Principal principal, @PathVariable UUID id) {
        return workflow.get(me(principal), id);
    }

    @PostMapping("/products/{id}/actions")
    Workflow.ProductView command(Principal principal, @PathVariable UUID id, @RequestBody Workflow.Command command) {
        return workflow.command(me(principal), id, command);
    }

    @PostMapping("/products/{id}/draft")
    WorkflowStore.Draft saveDraft(Principal principal, @PathVariable UUID id, @RequestBody Workflow.DraftInput request) {
        return workflow.saveDraft(me(principal), id, request);
    }
}
