import {
    DestinationSettingsForm,
    Dialog,
    addAlert,
    escapeText,
    getCookie,
    getJson,
    gettext,
    post
} from "fwtoolkit"

const SERVER_TYPE_LABELS = {
    forgejo: "Forgejo",
    gitea: "Gitea",
    github: "GitHub",
    gitlab: "GitLab"
}

const SCOPE_NOTES = {
    github: gettext(
        "Use a Classic Personal Access Token (Settings → Developer settings → Personal access tokens → Tokens (classic)). Fine-grained tokens are not supported. The token needs the 'repo' scope."
    ),
    gitlab: gettext(
        "Use a Personal Access Token from your User Settings → Access Tokens. Project or Group tokens will not work. The token needs the 'api' scope."
    ),
    forgejo: gettext(
        "The token needs the following scopes: 'repo' (to read and write repository contents) and 'read:user' (to list your repositories)."
    ),
    gitea: gettext(
        "The token needs the following scopes: 'repo' (to read and write repository contents) and 'read:user' (to list your repositories)."
    )
}

export class GitServerManagerDialog {
    constructor(onChange) {
        this.onChange = onChange
    }

    open() {
        return getJson("/api/gitrepo_export/manage_git_servers/").then(
            ({servers}) => {
                this.showDialog(servers)
            }
        )
    }

    showDialog(servers) {
        const content = this.renderServerList(servers)
        const buttons = [
            {
                text: gettext("Close"),
                classes: "fw-dark",
                click: () => {
                    dialog.close()
                    if (this.onChange) {
                        this.onChange()
                    }
                }
            }
        ]
        const dialog = new Dialog({
            title: gettext("Manage Git Servers"),
            width: 500,
            body: content,
            buttons,
            onClose: () => settingsForm.destroy()
        })
        dialog.open()
        const settingsForm = new DestinationSettingsForm({
            dom: dialog.dialogEl.querySelector<HTMLElement>(
                "#git-add-server-form"
            ),
            label: gettext("Add Git Server"),
            fields: [
                {
                    id: "server_type",
                    type: "select",
                    label: gettext("Server Type"),
                    options: Object.entries(SERVER_TYPE_LABELS).map(
                        ([value, label]) => ({value, label})
                    )
                },
                {
                    id: "instance_url",
                    type: "text",
                    label: gettext("Instance URL"),
                    placeholder: "https://code.example.org",
                    required: values => values.server_type !== "github",
                    visible: values => values.server_type !== "github"
                },
                {
                    id: "name",
                    type: "text",
                    label: gettext("Name (label)"),
                    placeholder: gettext("My Server")
                },
                {
                    id: "token",
                    type: "password",
                    label: gettext("PAT Token"),
                    required: true
                }
            ],
            values: {server_type: "forgejo"},
            submitLabel: gettext("Verify & Save"),
            onChange: values => {
                dialog.dialogEl.querySelector("#git-scope-note").textContent =
                    SCOPE_NOTES[String(values.server_type)] || ""
            },
            onSubmit: values => this.addServer(dialog, values)
        })
        this.bind(dialog)
        settingsForm.focus()
    }

    renderServerList(servers) {
        const rows = servers.length
            ? servers
                  .map(
                      s => `
                <tr>
                    <td>${escapeText(SERVER_TYPE_LABELS[s.type] || s.type)}</td>
                    <td>${escapeText(s.name || s.url || "—")}</td>
                    <td>${escapeText(s.url || "—")}</td>
                    <td>
                        <button type="button"
                            class="git-delete-server fw-dialog-titlebar-button ui-widget ui-state-default ui-corner-all ui-button-text-only fw-button fw-dark fw-small"
                            data-server-id="${s.id}">
                            ${gettext("Delete")}
                        </button>
                    </td>
                </tr>`
                  )
                  .join("")
            : `<tr><td colspan="4">${gettext("No git servers configured.")}</td></tr>`

        return `<table class="fw-dialog-table git-server-list">
            <thead>
                <tr>
                    <th>${gettext("Type")}</th>
                    <th>${gettext("Name")}</th>
                    <th>${gettext("URL")}</th>
                    <th></th>
                </tr>
            </thead>
            <tbody>${rows}</tbody>
        </table>
        <hr>
        <h4>${gettext("Add Git Server")}</h4>
        <p class="fw-note-el" id="git-scope-note">
            ${SCOPE_NOTES.forgejo}
        </p>
        <div id="git-add-server-form"></div>`
    }

    bind(dialog) {
        dialog.dialogEl.querySelectorAll(".git-delete-server").forEach(btn => {
            btn.addEventListener("click", () => {
                this.deleteServer(dialog, btn.dataset.serverId)
            })
        })
    }

    async addServer(dialog, values) {
        const serverType = String(values.server_type)
        const instanceUrl = String(values.instance_url || "").trim()
        const name = String(values.name || "").trim()
        const token = String(values.token || "").trim()
        try {
            await post("/api/gitrepo_export/manage_git_servers/", {
                server_type: serverType,
                instance_url: instanceUrl,
                name,
                token
            })
        } catch (response) {
            let message = gettext(
                "Could not verify server. Check the URL and token."
            )
            if (response && typeof response.text === "function") {
                const text = await response.text().catch(() => "")
                message = text || message
            }
            return {ok: false as const, message}
        }
        addAlert("info", gettext("Git server added successfully."))
        dialog.close()
        this.open()
    }

    deleteServer(dialog, serverId) {
        const csrfToken = getCookie("csrftoken")
        fetch("/api/gitrepo_export/manage_git_servers/", {
            method: "DELETE",
            headers: {
                "X-CSRFToken": csrfToken,
                "Content-Type": "application/json",
                "X-Requested-With": "XMLHttpRequest"
            },
            credentials: "include",
            body: JSON.stringify({server_id: parseInt(serverId)})
        })
            .then(response => {
                if (!response.ok) {
                    throw new Error()
                }
                addAlert("info", gettext("Git server deleted."))
                dialog.close()
                this.open()
            })
            .catch(() => {
                addAlert("error", gettext("Could not delete git server."))
            })
    }
}
