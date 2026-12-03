# AGENTS.md – Repository-wide coding agent instructions

## 1. Mission and sources of truth

Build a maintainable, well-documented, extensible and thoroughly tested GNOME extension for dynamic, non-rectangular two-dimensional workspaces. Horizontal work areas can contain independently sized vertical workspace stacks. Application placement and session restoration are separate long-term goals. The project is intended to become public and community-maintained.

Read before working:
- `PROJECT_VISION.md`: agreed product goals, quality requirements and unresolved decisions.
- `IMPLEMENTATION_PLAN.md`: proposed milestones, task IDs and completion criteria.
- Relevant existing architecture decisions, documentation, tests and more specific repository instructions, if present.

The user's explicit decisions and task scope govern implementation. Examples in planning documents are not defaults or requirements. Treat proposals as proposals. Do not assume the roadmap is already implemented. Do not change the product vision, agreed decisions or these instructions merely to make a task easier.

## 2. Working process

1. Inspect the repository, current changes and relevant tests. Identify the milestone and task in scope.
2. Establish the acceptance criteria and relevant constraints. For multi-step work, outline a short execution plan and validation approach before editing.
3. Check existing solutions and authoritative documentation for unfamiliar APIs. Record consequential assumptions and verify them before relying on them.
4. Implement a small, coherent change with its tests and documentation. Reuse sound existing conventions.
5. Run the relevant checks using the repository's documented commands. Inspect the diff for unrelated changes, accidental data exposure and regressions.
6. Report the outcome, test evidence, limitations and next step. Update task status only when supported by evidence.

Ask for a decision when an unresolved choice materially affects product behavior, architecture, security, compatibility, dependencies, licensing or irreversible operations. Present options and trade-offs. Continue with safe, independent work where possible. Make ordinary, reversible implementation choices within the agreed scope without unnecessary interruptions; disclose meaningful assumptions.

Do not implement later milestones opportunistically. Do not invent a requirement or expand scope to solve a different problem.

## 3. Architecture and code quality

- Prioritize correctness, readability, maintainability and testability over cleverness or premature optimization.
- Use clear, descriptive names for files, classes, functions and variables. Follow established conventions once agreed.
- Keep responsibilities cohesive and dependencies explicit. Separate workspace management, navigation/UI, application placement and session restoration as appropriate to the implementation.
- Keep GNOME-independent logic testable without a running GNOME Shell wherever practical. Isolate platform-specific and version-sensitive details behind clearly documented boundaries.
- Prefer the simplest design that meets the requirements; do not add frameworks, patterns, layers or abstractions without a demonstrated need.
- Avoid duplication, unnecessary global state, hidden side effects and silent failures. Make state ownership and resource lifecycles clear.
- Preserve existing public behavior unless a change is explicitly in scope. Keep changes small and reviewable; no unrelated refactoring.
- Propose consequential technology, dependency and architecture choices with rationale, alternatives and maintenance impact before adopting them. Document accepted decisions in the repository's established format.

## 4. GNOME integration and compatibility

- Determine the actual target GNOME version and runtime. Verify relevant APIs against authoritative documentation or version-matched source code; never invent method names or signatures.
- Prefer documented interfaces. Keep unavoidable private APIs and version-specific workarounds narrowly scoped, justified and tested. Avoid broad monkey patches.
- Consider interactions with GNOME's native workspace management, asynchronous window events, and other extensions such as Custom Hot Corners.
- Handle external workspace changes, invalid references, reentrant events and partial failures safely. Explicitly define relevant state invariants and synchronization behavior.
- Ensure repeated enable/disable cycles are safe. Disconnect signals, cancel pending work and release resources that the extension owns. Do not close user windows during cleanup.
- Change desktop settings only when necessary and authorized; document and safely restore settings owned by the extension without overwriting unrelated user changes.
- Use isolated GNOME test sessions or VMs for disruptive integration tests. Do not restart, log out, modify or disrupt the user's active desktop without explicit permission.
- Declare GNOME versions supported only after meaningful verification. Document porting steps and known limitations. Do not bypass compatibility checks to claim support.

## 5. Testing and evidence

Testing is part of every implementation task, not a final phase.

- Add or update automated tests for changed behavior. Cover normal cases, boundaries, errors and regressions. For bug fixes, reproduce the failure in a regression test when feasible.
- Test core logic independently and verify platform behavior with real GNOME integration tests; mocks alone do not prove GNOME compatibility.
- For workspace changes, consider uneven columns, first/last/only workspace, creation/removal, navigation, window moves and state consistency after external events.
- For application rules, consider multiple windows, missing or changed target workspaces, timing and manual moves.
- For session restoration, consider missing apps, invalid data, repeated restore attempts and real logout/reboot tests. Do not claim restoration of arbitrary process state.
- For lifecycle changes, verify enable/disable/re-enable, cleanup and failure recovery. Check that existing windows and user data remain safe.
- Run applicable automated tests, static checks and package/build validation as defined by the repository. If a required check cannot run, report the exact limitation; do not substitute a mock result and call it equivalent.
- Never weaken tests, remove assertions, suppress errors or fabricate results to obtain a passing status. Coverage is a signal, not proof of correctness. Do not introduce unagreed numeric thresholds.

## 6. Documentation

Update documentation alongside behavior or interface changes. Describe user-facing behavior, setup, usage, configuration, development and test commands, compatibility and known limitations as relevant.

- Document public/internal cross-component interfaces, inputs, outputs, side effects, ownership and failure behavior where useful.
- Explain non-obvious reasons, invariants and GNOME-specific constraints; avoid comments that merely repeat the code.
- Record material design decisions, rejected alternatives and trade-offs in the established decision log. Distinguish verified facts from assumptions.
- Keep examples accurate and commands reproducible. Do not document planned features as existing.
- Write clear, consistent documentation for both users and future contributors. Follow the agreed repository language and conventions; do not perform wholesale translation without approval.

## 7. Safety, privacy and reliability

- Protect user windows, session data and desktop usability. Favor safe recovery over destructive cleanup; do not remove occupied workspaces automatically unless explicitly intended and safely handled.
- Keep application placement and session restoration separate from core workspace functionality; failures in optional functionality should not unnecessarily disable the core.
- Treat persisted data, window metadata and external inputs as untrusted. Validate before acting. If persistence is introduced, address corruption, migrations, safe writes and recoverability.
- Minimize sensitive session data. Never store or log secrets, tokens or passwords. Do not execute arbitrary commands from restored session data.
- Do not introduce network access, telemetry, elevated privileges or unnecessary permissions without a justified, approved requirement.
- Verify dependency provenance and license compatibility before adoption. Do not copy third-party code without checking its license and attribution obligations.

## 8. Git and collaboration

- Inspect working tree status before editing. Preserve existing user and other-agent changes. Never discard, overwrite or revert unrelated work.
- Keep diffs focused on the task. Do not rewrite history, force-push, delete branches, publish the repository, change remote settings or create releases without explicit authorization.
- Follow the agreed branch, commit and review workflow. Do not assume permission to commit, push or merge simply because a task is assigned.
- Organize branches by feature: continue a suitable existing feature branch or create one for a distinct feature, rather than automatically creating a branch per task. Use the naming pattern `<ticket-number>-feature/<description>`, where the prefix is the assigned ticket number (for example, `123-feature/workspace-model`).
- The integration branch is `development`. Merge into it only on the user's explicit instruction. Commit and push only on explicit instruction as well. Verify branch existence before use; do not create branches merely because this workflow is documented.
- If changes conflict with concurrent work, avoid destructive resolution. Explain the conflict and coordinate the necessary decision.
- Write code and docs as if an unfamiliar external contributor will maintain them. Keep setup and test procedures accessible and reproducible.

## 9. Completion and reporting

A task is complete only when agreed acceptance criteria are met, required validation passes, relevant documentation is updated, and known limitations are disclosed. Follow the Definition of Done in `IMPLEMENTATION_PLAN.md`.

At the end of each task, provide a concise report:
- Milestone/task ID and status (completed, partial or blocked).
- What changed and why; significant decisions or assumptions.
- Tests/checks actually run, their outcomes, and checks not run with reasons.
- Remaining risks, limitations, open decisions and next actionable step.

Update the plan only for verified progress. Never check off unfinished work or claim unsupported compatibility. If the required environment is unavailable, leave the affected validation open and explain how to reproduce it.

## 10. Keep these instructions current

Once technologies, layout and commands are agreed, extend this file with actual repository-specific build/test commands and architecture constraints. Keep it concise and actionable; detailed rationale belongs in project documentation. Do not duplicate shared instructions in `CLAUDE.md` or silently replace them with tool-specific rules.

## 11. Current development commands and boundaries

The extension uses TypeScript with strict checking, including `skipLibCheck: false`, compiled to JavaScript ES modules for GJS. Keep compiler checks enabled and update exact dependency versions together with the lockfile. See the [development decision](docs/decisions/0001-m1-development-baseline.md).

Run these commands from the repository root:

| Command | Purpose |
| --- | --- |
| `npm ci --ignore-scripts` | Install the locked development dependencies without installation scripts. |
| `npm run check` | Run strict type checking, package/CLI tests, M0 launcher tests, build and GNOME ZIP validation. |
| `npm run check:package` | Validate the existing generated ZIP, including GJS syntax; does not rebuild or install it. |
| `npm run test:m3-overview` | Run safety tests and GJS syntax checks for the isolated M3 overview experiment; does not start GNOME Shell. |

Local checks require Node.js/npm, Python 3, GJS and `gnome-extensions`; they do not require a running Shell or change desktop settings. Generated `dist/` and `build/` contents are not source files. Actual extension loading and lifecycle checks belong in the isolated test environment described in the [test guide](docs/testing.md).

A successful clean source-copy check is not a fresh Git-checkout or VM-integration result. Preserve those distinctions when reporting M1 progress; do not claim GNOME compatibility from compilation, mocks or ZIP validation.

The disposable M3 overview experiment is separate from product sources and packaging. Its real runner is restricted to the dedicated KVM/QEMU GNOME 51 test VM; see [experiment instructions](experiments/m3-overview/README.md). Do not use it as acceptance for the full M3 UI or physical touchpad gestures.
