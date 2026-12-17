import { useState } from "react";
import type { User } from "./model";
import { api } from "./plans";

export default function TeamAccess({
  user,
  pending,
  created,
}: {
  user: User;
  pending: number;
  created: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, show] = useState("");
  async function logout() {
    if (
      pending &&
      !confirm(
        "Unsynced reports stay on this device. Sign back in as " +
          user.id +
          " to upload them. Sign out?",
      )
    )
      return;
    setBusy(true);
    try {
      await api("logout", {});
    } catch {
      if (
        !confirm(
          "Could not revoke the server session. Sign out on this device only?",
        )
      ) {
        setBusy(false);
        return;
      }
    }
    localStorage.removeItem("session623");
    location.reload();
  }
  return (
    <>
      <div className="row">
        <strong>{user.id}</strong>
        <span className="badge">{user.role}</span>
      </div>
      {user.role === "lead" && (
        <details className="card team-access">
          <summary>Add a teammate</summary>
          <form
            className="stack"
            autoComplete="off"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              setBusy(true);
              show("");
              try {
                const { id, role } = await api(
                  "members",
                  Object.fromEntries(new FormData(form)),
                );
                form.reset();
                created();
                show(
                  "Created " +
                    role +
                    " account for " +
                    id +
                    ". Share the sign-in details privately.",
                );
              } catch (err) {
                show(String(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              New scout ID
              <input
                name="id"
                required
                maxLength={40}
                pattern="[a-zA-Z0-9_.\-]+"
                placeholder="e.g. scout07"
              />
            </label>
            <label>
              Team role{" "}
              <select name="role">
                <option value="scout">Scout</option>
                <option value="strategist">Strategist</option>
              </select>
            </label>
            <small>
              Both roles can scout. Strategists can also see and edit private
              picks and match plans.
            </small>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={256}
                placeholder="At least 12 characters"
                required
              />
            </label>
            <button disabled={busy} className="primary">
              Create account
            </button>
            <div role="status">{message}</div>
          </form>
        </details>
      )}
      <button disabled={busy} onClick={logout}>
        Sign out · {user.id}
      </button>
    </>
  );
}
