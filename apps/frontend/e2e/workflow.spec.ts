import { test, expect, type Page } from "@playwright/test";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { parseEnv } from "node:util";
import { createHmac, randomBytes, randomUUID } from "node:crypto";

test("real browser: employee, agent, admin, email and permission workflows", async ({
  browser,
}) => {
  const envFile = resolve(process.env.UI_ENV_FILE ?? "../../.env");
  const env = parseEnv(readFileSync(envFile, "utf8"));
  function credential(key: string) {
    if (env[key]) return env[key];
    // Only the local test runner needs these values. Keep them in memory.
    const signingKey = key === "JWT_SECRET";
    if (!signingKey && !/^SEED_(ADMIN|AGENT|EMPLOYEE)_PASSWORD$/.test(key))
      throw new Error(`Missing ${key} in the test environment`);
    const args = signingKey
      ? ["exec", "-T", "backend", "node", "/opt/deskflow/key.cjs", "JWT"]
      : ["run", "--rm", "--no-deps", "-T", "migrate", "printenv", key];
    try {
      return execFileSync("docker", ["compose", ...args], {
        cwd: dirname(envFile),
        encoding: "utf8",
        stdio: "pipe",
        timeout: 30000,
      }).trim();
    } catch {
      throw new Error(`Could not read ${key} from the local Compose project`);
    }
  }
  const evidencePath = resolve(process.env.UI_EVIDENCE_DIR ?? "../../docs/step5");
  mkdirSync(evidencePath, { recursive: true });
  const stamp = Date.now().toString(36);
  const title = `VPN help from frontend ${stamp}`;
  const otherName = `UI Employee ${stamp}`;
  const otherEmail = `ui-${stamp}@example.test`;
  const otherPassword = randomBytes(24).toString("hex") + "X1!";
  const employeeContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  const agentContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  const adminContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  const otherContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  const employee = await employeeContext.newPage();
  const agent = await agentContext.newPage();
  const admin = await adminContext.newPage();
  const other = await otherContext.newPage();
  const base = process.env.UI_BASE_URL ?? "http://localhost:3000";
  const backend = process.env.UI_API_URL ?? "http://localhost:4000";
  const mailpit = process.env.UI_MAILPIT_URL ?? "http://localhost:8025";
  let ticketId = "";
  let otherTicketId = "";
  let mailId = "";
  let screenshot: Buffer;
  let attachmentId = "";
  async function saveChanges(page: Page) {
    const pending = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/backend/tickets/${ticketId}`) &&
        response.request().method() === "PATCH",
    );
    await page.getByRole("button", { name: "Save changes" }).click();
    const response = await pending;
    expect(response.status()).toBe(200);
    return response.json();
  }
  async function login(page: Page, email: string, password: string) {
    await page.goto(`${base}/login`);
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    const response = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/backend/auth/login") &&
        r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    expect((await response).status()).toBe(200);
    expect(Object.keys(await (await response).json())).toEqual([
      "authenticated",
    ]);
    await expect(page).toHaveURL(/\/tickets$/);
    await expect(
      page.getByRole("heading", { name: /My tickets|All tickets/ }),
    ).toBeVisible();
  }
  async function create(page: Page, name: string) {
    await page.goto(`${base}/tickets/new`);
    await page.getByLabel("Ticket title").fill(name);
    await page
      .getByLabel("Category", { exact: true })
      .selectOption({ label: "Network" });
    await page.getByLabel("Priority", { exact: true }).selectOption("HIGH");
    await page
      .getByLabel("Description", { exact: true })
      .fill(
        "Created through the real DeskFlow frontend to verify support workflow.",
      );
    await page.getByRole("button", { name: "Submit ticket" }).click();
    await expect(
      page.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    return new URL(page.url()).pathname.split("/").at(-1)!;
  }
  try {
    await test.step("protected routes redirect; seeded Employee login persists only in HttpOnly cookie", async () => {
      await employee.goto(`${base}/tickets`);
      await expect(employee).toHaveURL(/\/login$/);
      await login(
        employee,
        credential("SEED_EMPLOYEE_EMAIL"),
        credential("SEED_EMPLOYEE_PASSWORD"),
      );
      const cookie = (await employeeContext.cookies()).find(
        (c) => c.name === "deskflow_session",
      );
      expect(cookie?.httpOnly).toBe(true);
      expect(cookie?.sameSite).toBe("Strict");
      expect(cookie?.secure).toBe(false);
      expect(
        await employee.evaluate(() =>
          document.cookie.includes("deskflow_session"),
        ),
      ).toBe(false);
      expect(await employee.evaluate(() => localStorage.length)).toBe(0);
      await employee.reload();
      await expect(
        employee.getByRole("heading", { name: "My tickets" }),
      ).toBeVisible();
      await expect(
        employee.getByRole("link", { name: "Dashboard", exact: true }),
      ).toHaveCount(0);
    });
    await test.step("Employee creates a ticket, filters list, views history and adds a comment", async () => {
      ticketId = await create(employee, title);
      await expect(
        employee.getByText(
          "Ticket created. Your support team can now review it.",
        ),
      ).toBeVisible();
      await employee
        .getByLabel("Add a comment")
        .fill("Employee: VPN fails when connecting from home.");
      await employee.getByRole("button", { name: "Post comment" }).click();
      await expect(
        employee.getByText("Employee: VPN fails when connecting from home.", {
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        employee.getByText("No changes recorded yet."),
      ).toBeVisible();
      await employee.goto(`${base}/tickets`);
      await employee.getByLabel("Status", { exact: true }).selectOption("OPEN");
      await employee
        .getByLabel("Priority", { exact: true })
        .selectOption("HIGH");
      await expect(
        employee.getByRole("link").filter({ hasText: title }),
      ).toBeVisible();
      await employee
        .getByLabel("Status", { exact: true })
        .selectOption("CLOSED");
      await expect(employee.getByText("No tickets found")).toBeVisible();
      await employee.goto(`${base}/tickets/${ticketId}`);
      await expect(
        employee.getByRole("heading", { name: title, exact: true }),
      ).toBeVisible();
      await expect(
        employee.getByText("Employee: VPN fails when connecting from home.", {
          exact: true,
        }),
      ).toBeVisible();
      await employee.screenshot({
        path: resolve(evidencePath, "employee-ticket.png"),
        fullPage: true,
      });
    });
    await test.step("Employee attaches a screenshot to an accessible ticket", async () => {
      await expect(employee.getByText("No screenshots attached yet.")).toBeVisible();
      screenshot = await employee.screenshot();
      await employee.getByLabel("Choose screenshot").setInputFiles({
        name: "issue.png", mimeType: "image/png", buffer: screenshot,
      });
      const attached = employee.waitForResponse(r =>
        r.url().endsWith(`/tickets/${ticketId}/attachments`) && r.request().method() === "POST"
      );
      await employee.getByRole("button", { name: "Attach screenshot" }).click();
      const response = await attached;
      expect(response.status()).toBe(201);
      attachmentId = (await response.json()).id;
      await expect(employee.getByText("Screenshot attached.")).toBeVisible();
      await expect(employee.getByText("issue.png", { exact: true })).toBeVisible();
    });
    await test.step("Agent assigns, advances status, comments; worker delivers actual Mailpit email", async () => {
      await login(
        agent,
        credential("SEED_AGENT_EMAIL"),
        credential("SEED_AGENT_PASSWORD"),
      );
      await agent.goto(`${base}/tickets/${ticketId}`);
      const pendingDownload = agent.waitForEvent("download");
      await agent.getByRole("button", { name: "Download issue.png" }).click();
      const downloaded = await pendingDownload;
      expect(downloaded.suggestedFilename()).toBe("issue.png");
      expect(readFileSync(await downloaded.path()).equals(screenshot)).toBe(true);
      await agent
        .getByLabel("Assignee", { exact: true })
        .selectOption({ label: "DeskFlow Agent" });
      await saveChanges(agent);
      await expect(
        agent.getByText("Ticket updated successfully."),
      ).toBeVisible();
      await expect(
        agent.getByText("assigned the ticket to", { exact: false }),
      ).toBeVisible();
      await agent
        .getByLabel("Add a comment")
        .fill("Agent: Please reconnect after the network update.");
      await agent.getByRole("button", { name: "Post comment" }).click();
      await expect(
        agent.getByText("Agent: Please reconnect after the network update.", {
          exact: true,
        }),
      ).toBeVisible();
      await expect
        .poll(
          async () => {
            const inbox = await (
              await agent.request.get(`${mailpit}/api/v1/messages`)
            ).json();
            const message = inbox.messages.find(
              (m: { Subject: string; ID: string }) =>
                m.Subject === `[DeskFlow] Assigned: ${title}`,
            );
            mailId = message?.ID ?? "";
            return !!message;
          },
          { timeout: 30000 },
        )
        .toBe(true);
      const message = await (
        await agent.request.get(
          `${mailpit}/api/v1/message/${mailId}`,
        )
      ).json();
      expect(message.Text.includes(ticketId)).toBe(true);
      await agent
        .getByLabel("Status", { exact: true })
        .selectOption("IN_PROGRESS");
      await saveChanges(agent);
      await expect(
        agent.getByText("changed status from Open to In progress", {
          exact: false,
        }),
      ).toBeVisible();
      await agent.screenshot({
        path: resolve(evidencePath, "agent-workflow.png"),
        fullPage: true,
      });
      await employee.reload();
      await expect(
        employee.getByText(
          "Agent: Please reconnect after the network update.",
          { exact: true },
        ),
      ).toBeVisible();
      await agent
        .getByLabel("Status", { exact: true })
        .selectOption("RESOLVED");
      await saveChanges(agent);
      await expect(agent.getByLabel("Status", { exact: true })).toHaveValue(
        "RESOLVED",
      );
    });
    await test.step("persisted API detail, history and comments match the UI workflow", async () => {
      const detailResponse = await agent.request.get(
        `${base}/api/backend/tickets/${ticketId}`,
      );
      expect(detailResponse.status()).toBe(200);
      const detail = await detailResponse.json();
      const actor = await (
        await agent.request.get(`${base}/api/backend/users/me`)
      ).json();
      const creator = await (
        await employee.request.get(`${base}/api/backend/users/me`)
      ).json();
      expect(detail.status).toBe("RESOLVED");
      expect(detail.assigneeId).toBe(actor.id);
      expect(detail.createdById).toBe(creator.id);
      const history = await (
        await agent.request.get(`${base}/api/backend/tickets/${ticketId}/history`)
      ).json();
      expect(history.total).toBe(3);
      expect(
        history.items.map(
          (row: { field: string; oldValue: string | null; newValue: string }) => [
            row.field, row.oldValue, row.newValue,
          ],
        ),
      ).toEqual([
        ["assigneeId", null, actor.id],
        ["status", "OPEN", "IN_PROGRESS"],
        ["status", "IN_PROGRESS", "RESOLVED"],
      ]);
      expect(
        history.items.every(
          (row: { actorId: string; createdAt: string }) =>
            row.actorId === actor.id && !!row.createdAt,
        ),
      ).toBe(true);
      const comments = await (
        await agent.request.get(`${base}/api/backend/tickets/${ticketId}/comments`)
      ).json();
      expect(comments.total).toBe(2);
      expect(
        comments.items.map((row: { authorId: string }) => row.authorId),
      ).toEqual([creator.id, actor.id]);
      expect((await agent.request.get(`${backend}/api/tickets`)).status()).toBe(401);
    });
    await test.step("dashboard reflects real counts and links to filtered tickets", async () => {
      await agent.goto(`${base}/dashboard`);
      await expect(
        agent.getByRole("heading", { name: "Support dashboard" }),
      ).toBeVisible();
      const counts = await (
        await agent.request.get(`${base}/api/backend/dashboard`)
      ).json();
      const resolved = agent
        .getByRole("link")
        .filter({ hasText: /Resolved.*View tickets/ });
      await expect(resolved).toContainText(String(counts.byStatus.RESOLVED));
      await agent.screenshot({
        path: resolve(evidencePath, "dashboard.png"),
        fullPage: true,
      });
      await resolved.click();
      await expect(agent.getByLabel("Status", { exact: true })).toHaveValue(
        "RESOLVED",
      );
      await expect(
        agent.getByRole("link").filter({ hasText: title }),
      ).toBeVisible();
    });
    await test.step("registration is EMPLOYEE-only; ownership, CSRF and role restrictions hold through BFF", async () => {
      await other.goto(`${base}/register`);
      await other.getByLabel("Full name").fill(otherName);
      await other.getByLabel("Email address").fill(otherEmail);
      await other.getByLabel("Password", { exact: true }).fill(otherPassword);
      await other
        .getByRole("button", { name: "Create account", exact: true })
        .click();
      await expect(other).toHaveURL(/\/login\?registered=1$/);
      await login(other, otherEmail, otherPassword);
      const denied = await other.request.get(
        `${base}/api/backend/tickets/${ticketId}/attachments/${attachmentId}`,
      );
      expect(denied.status()).toBe(404);
      otherTicketId = await create(other, `Private employee ticket ${stamp}`);
      await employee.goto(`${base}/tickets/${otherTicketId}`);
      await expect(employee.getByRole("main").getByRole("alert")).toContainText(
        "Ticket not found",
      );
      await expect(
        employee.getByText(`Private employee ticket ${stamp}`, { exact: true }),
      ).toHaveCount(0);
      await employee.goto(`${base}/dashboard`);
      await expect(employee.getByRole("main").getByRole("alert")).toContainText(
        "Access restricted",
      );
      await employee.goto(`${base}/users`);
      await expect(employee.getByRole("main").getByRole("alert")).toContainText(
        "Only Admins",
      );
      const csrf = await employee.request.post(
        `${base}/api/backend/auth/logout`,
        {
          headers: {
            Origin: "https://attacker.example",
            "X-DeskFlow-Request": "1",
          },
        },
      );
      expect(csrf.status()).toBe(403);
      const spoof = await employee.request.post(
        `${base}/api/backend/auth/register`,
        {
          headers: { Origin: base, "X-DeskFlow-Request": "1" },
          data: {
            name: "Attempt",
            email: `spoof-${stamp}@example.test`,
            password: otherPassword,
            role: "ADMIN",
          },
        },
      );
      expect(spoof.status()).toBe(400);
    });
    await test.step("Admin changes a user role; existing session sees new permission and demotion", async () => {
      await login(
        admin,
        credential("SEED_ADMIN_EMAIL"),
        credential("SEED_ADMIN_PASSWORD"),
      );
      await admin.goto(`${base}/users`);
      await admin
        .getByRole("button", {
          name: `Change role for ${otherName}`,
          exact: true,
        })
        .click();
      await admin.getByLabel("Role", { exact: true }).selectOption("AGENT");
      await admin.getByRole("button", { name: "Save role" }).click();
      await expect(admin.getByRole("dialog")).toHaveCount(0);
      await other.goto(`${base}/dashboard`);
      await expect(
        other.getByRole("heading", { name: "Support dashboard" }),
      ).toBeVisible();
      await admin
        .getByRole("button", {
          name: `Change role for ${otherName}`,
          exact: true,
        })
        .click();
      await admin.getByLabel("Role", { exact: true }).selectOption("EMPLOYEE");
      await admin.getByRole("button", { name: "Save role" }).click();
      await expect(admin.getByRole("dialog")).toHaveCount(0);
      await other.reload();
      await expect(other.getByRole("main").getByRole("alert")).toContainText(
        "Access restricted",
      );
      await admin.screenshot({
        path: resolve(evidencePath, "admin-users.png"),
        fullPage: true,
      });
    });
    await test.step("mobile navigation, keyboard dialog, logout and expired session handling", async () => {
      await employee.setViewportSize({ width: 390, height: 844 });
      await employee.goto(`${base}/tickets`);
      await employee.getByRole("button", { name: "Open navigation" }).click();
      await expect(employee.getByRole("dialog")).toBeVisible();
      await employee.keyboard.press("Escape");
      await expect(employee.getByRole("dialog")).toHaveCount(0);
      await expect(
        employee.getByRole("link").filter({ hasText: title }),
      ).toBeVisible();
      await employee.screenshot({
        path: resolve(evidencePath, "mobile-tickets.png"),
        fullPage: true,
      });
      expect(
        await employee.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      const priorToken = (await employeeContext.cookies()).find(
        (c) => c.name === "deskflow_session",
      )!.value;
      await employee.getByRole("button", { name: "Open navigation" }).click();
      await employee
        .getByRole("button", { name: "Sign out", exact: true })
        .click();
      await expect(employee).toHaveURL(/\/login$/);
      expect(
        (await employeeContext.cookies()).some(
          (c) => c.name === "deskflow_session",
        ),
      ).toBe(false);
      await employee.goto(`${base}/tickets`);
      await expect(employee).toHaveURL(/\/login$/);
      const revoked = await employee.request.get(
        `${backend}/api/users/me`,
        { headers: { Authorization: `Bearer ${priorToken}` } },
      );
      expect(revoked.status()).toBe(401);
      const agentToken = (await agentContext.cookies()).find(
        (c) => c.name === "deskflow_session",
      )!.value;
      await agent.request.post(`${base}/api/backend/auth/logout`, {
        headers: { Origin: base, "X-DeskFlow-Request": "1" },
      });
      const [header, originalPayload] = agentToken.split(".");
      const payload = JSON.parse(
        Buffer.from(originalPayload, "base64url").toString(),
      );
      payload.jti = randomUUID();
      payload.exp = Math.floor(Date.now() / 1000) - 60;
      const unsigned = `${header}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}`;
      const expiredToken = `${unsigned}.${createHmac("sha256", credential("JWT_SECRET")).update(unsigned).digest("base64url")}`;
      await agentContext.addCookies([
        {
          name: "deskflow_session",
          value: expiredToken,
          url: base,
          httpOnly: true,
          sameSite: "Strict",
        },
      ]);
      await agent.reload();
      await expect(agent).toHaveURL(/\/login\?expired=1$/);
      await admin
        .getByRole("button", { name: "Sign out", exact: true })
        .click();
      await expect(admin).toHaveURL(/\/login$/);
    });
    writeFileSync(
      resolve(evidencePath, "browser-evidence.json"),
      JSON.stringify(
        {
          verifiedAt: new Date().toISOString(),
          browser: "Microsoft Edge (Playwright)",
          ticketId,
          otherTicketId,
          mailpitId: mailId,
          registeredEmployee: otherEmail,
          attachmentId,
          scenarios: 9,
        },
        null,
        2,
      ) + "\n",
    );
  } finally {
    for (const context of [
      employeeContext,
      agentContext,
      adminContext,
      otherContext,
    ]) {
      await context.request
        .post(`${base}/api/backend/auth/logout`, {
          headers: { Origin: base, "X-DeskFlow-Request": "1" },
        })
        .catch(() => undefined);
      await context.close();
    }
  }
});
