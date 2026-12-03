import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';

const baseURL = process.env.FELT_BASE_URL ?? 'http://127.0.0.1:3000';
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ['--no-sandbox'],
});
const errors = [];

try {
  const players = await Promise.all(['Alex', 'Blair', 'Casey', 'Drew', 'Emery'].map(async (name, index) => {
    const context = await browser.newContext({
      baseURL,
      viewport: index % 2 === 0 ? { width: 1360, height: 900 } : { width: 390, height: 844 },
    });
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    return { name, context, page };
  }));
  const [alex, blair, casey, drew, emery] = players;
  const host = alex.page;
  const button = (page, name) => page.getByRole('button', { name, exact: true });
  await host.goto('/');
  await button(host, 'Create a room').click();
  await host.getByLabel('Display name').fill(alex.name);
  await host.getByLabel('Starting stack').fill('100');
  await host.getByLabel('Small blind').fill('5');
  await host.getByLabel('Big blind').fill('10');
  await button(host, 'Create room').click();
  const hostRecovery = await host.getByLabel('Private recovery code').inputValue();
  await button(host, 'Continue').click();
  await host.waitForURL('**/room/*');
  await host.getByRole('heading', { name: 'Waiting for players' }).waitFor();
  const invite = new URL(host.url()).pathname;
  const code = invite.split('/').at(-1);

  for (const { name, page } of players.slice(1)) {
    await page.goto(invite);
    await page.getByRole('heading', { name: 'Take a seat.' }).waitFor();
    await page.getByLabel('Display name').fill(name);
    await button(page, 'Join room').click();
    await button(page, 'Continue').click();
    await page.getByRole('heading', { name: 'Ready to start' }).waitFor();
  }

  const statePath = `/api/rooms/${code}`;
  await host.locator('.seat').filter({ hasText: emery.name }).waitFor();

  async function addChips(player, race = false) {
    const row = host.locator('.management-list li').filter({ hasText: player.name });
    await row.getByRole('button', { name: 'Top up' }).click();
    if (race) {
      // Change the room after the host submits to force a stale top-up.
      await host.route(`**${statePath}/commands`, async (route) => {
        const { snapshot } = await (await alex.context.request.get(statePath)).json();
        const change = await alex.context.request.post(`${statePath}/commands`, { data: {
          version: snapshot.version, requestId: randomUUID(), command: { type: 'dealer', id: snapshot.viewer },
        } });
        assert.equal(change.status(), 200);
        await route.continue();
      }, { times: 1 });
      await button(host, 'Add chips').click();
      await host.getByRole('dialog').getByText('The table changed.', { exact: false }).waitFor();
      assert.equal(await host.getByLabel('Chips to add').inputValue(), '100');
    }
    await button(host, 'Add chips').click();
    await host.locator('.seat').filter({ hasText: player.name }).getByText('200 chips').waitFor();
  }
  await addChips(casey, true);
  await addChips(drew);
  await button(host, 'Start first hand').click();
  await button(host, 'Cards dealt').click();
  await button(drew.page, 'All-in').click();
  await button(emery.page, 'Call 100').click();
  await host.getByRole('heading', { name: 'Your turn' }).waitFor();

  const current = (await (await alex.context.request.get(statePath)).json()).snapshot;
  const staleCommand = { version: current.version - 1, requestId: randomUUID(), command: { type: 'act', move: 'call' } };
  assert.equal((await alex.context.request.post(`${statePath}/commands`, { data: staleCommand })).status(), 409);
  assert.equal((await blair.context.request.post(`${statePath}/commands`, { data: { ...staleCommand, version: current.version } })).status(), 400);
  assert.equal((await host.request.get(`${statePath}?since=${current.version}`)).status(), 204);

  await host.reload();
  await button(host, 'Call 100').click();
  await button(blair.page, 'Fold').click();
  await button(casey.page, 'Call 190').click();
  await button(host, 'Board complete').click();
  await host.getByRole('group', { name: 'Main pot · 405' }).getByLabel('Alex').check();
  await host.getByRole('group', { name: 'Main pot · 405' }).getByLabel('Emery').check();
  await host.getByRole('group', { name: 'Side pot 1 · 200' }).getByLabel('Casey').check();
  await button(host, 'Review payout').click();
  await host.getByText('+203', { exact: true }).waitFor();
  await host.getByText('+202', { exact: true }).waitFor();

  // Send the UI confirmation twice to exercise the database-backed command receipt.
  const atShowdown = (await (await alex.context.request.get(statePath)).json()).snapshot;
  const verification = Promise.withResolvers();
  await host.route(`**${statePath}/commands`, async (route) => {
    if (route.request().postDataJSON().command.type !== 'award') return route.continue();
    try {
      const responses = await Promise.all([route.fetch(), route.fetch()]);
      await route.fulfill({ response: responses[0] });
      for (const response of responses) {
        assert.equal(response.status(), 200);
        const { snapshot } = await response.json();
        assert.equal(snapshot.version, atShowdown.version + 1);
        assert.deepEqual(snapshot.room.players.map((seat) => seat.stack), [202, 95, 200, 0, 203]);
      }
      verification.resolve();
    } catch (error) {
      verification.reject(error);
    }
  });
  await button(host, 'Confirm payout').click();
  await verification.promise;
  await host.unroute(`**${statePath}/commands`);
  await emery.page.locator('.seat').filter({ hasText: 'Emery' }).getByText('203 chips').waitFor();
  await button(host, 'Start next hand').click();

  const recoveryContext = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  const recovered = await recoveryContext.newPage();
  await recovered.goto(invite);
  await button(recovered, 'Recover an existing seat').click();
  await recovered.getByLabel('Private recovery code').fill(hostRecovery);
  await button(recovered, 'Recover seat').click();
  await button(recovered, 'Cards dealt').waitFor();
  assert.equal((await alex.context.request.get(statePath)).status(), 401);
  const recoveredState = (await (await recoveryContext.request.get(statePath)).json()).snapshot;
  assert.deepEqual([recoveredState.room.hand.button, recoveredState.room.hand.smallSeat, recoveredState.room.hand.bigSeat], [1, 2, 4]);
  const anonymous = await browser.newContext({ baseURL });
  assert.equal((await anonymous.request.get(statePath)).status(), 401);
  await anonymous.close();

  for (const page of [blair.page, recovered]) {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    assert.equal(overflow, false, 'room must fit a mobile viewport');
  }
  await recovered.goto('/rules');
  await recovered.getByRole('heading', { name: 'Texas Hold’em rules', exact: true }).waitFor();
  assert.equal(await recovered.getByRole('table').getByRole('row').count(), 11);
  await recovered.getByRole('link', { name: /Official Poker TDA tournament rules/ }).waitFor();
  assert.equal(await recovered.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  // The tournament path ends when the final opponent loses their entire stack.
  const tournamentHost = casey.page;
  await tournamentHost.goto('/');
  await button(tournamentHost, 'Create a room').click();
  await tournamentHost.getByLabel('Display name').fill('Casey');
  await tournamentHost.getByRole('radio', { name: 'Tournament' }).check();
  await tournamentHost.getByLabel('Starting stack').fill('20');
  await button(tournamentHost, 'Create room').click();
  await button(tournamentHost, 'Continue').click();
  await tournamentHost.waitForURL('**/room/*');
  const finalist = blair.page;
  await finalist.goto(new URL(tournamentHost.url()).pathname);
  await finalist.getByLabel('Display name').fill('Blair');
  await button(finalist, 'Join room').click();
  await button(finalist, 'Continue').click();

  await button(tournamentHost, 'Start first hand').click();
  await button(tournamentHost, 'Cards dealt').click();
  await button(tournamentHost, 'Call 10').click();
  await button(tournamentHost, 'Board complete').click();
  await tournamentHost.getByRole('group', { name: 'Main pot · 40' }).getByLabel('Casey').check();
  await button(tournamentHost, 'Review payout').click();
  await button(tournamentHost, 'Confirm payout').click();
  await finalist.getByRole('heading', { name: 'Casey wins the tournament' }).waitFor();
  assert.deepEqual(errors, []);
  console.log(`Five-player browser game passed (${code}). Verified desktop and mobile actions, split pots, a stale top-up retry, a duplicate payout, recovery, a tournament finish, and the public rules page.`);
} finally {
  await browser.close();
}
