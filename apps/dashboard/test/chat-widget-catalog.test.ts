/**
 * The Chat widget tab's catalogue of the old customisation form: every old control has one row
 * in its old place, every setting the embed reads is editable in exactly one row, and every look
 * names a canonical token.
 */
import { describe, expect, it } from 'vitest';
import { canonicalTokenNames } from '@brewflocktechnologies-ui/design-tokens';
import { widgetFieldSpecs } from '../src/app/dashboard/chat-widget-fields';
import { chatWidgetCatalog, type CatalogRow } from '../src/app/dashboard/chat-widget-catalog';
import { WIDGET_FIELDS } from '../src/server/studio/widget';

const rows: CatalogRow[] = chatWidgetCatalog.flatMap((tab) => tab.accordions.flatMap((accordion) => accordion.sections.flatMap((section) => [...section.rows])));

describe('the old customisation form, in the Chat widget tab', () => {
  it('has the old tabs and the Appearance accordions, in the old order', () => {
    expect(chatWidgetCatalog.map((tab) => tab.label)).toEqual(['Appearance', 'Layout', 'Messages', 'Features', 'Forms', 'Code Snippet', 'Quick Share', 'Notifications']);
    expect(chatWidgetCatalog[0]!.accordions.map((accordion) => accordion.title)).toEqual([
      'Global Brand & Theme Controls',
      'Floating Greet Card Details',
      'Floating Bubble Button',
      'Chatbar Trigger Details',
      'Chat Window Details',
      'Welcome Dashboard Details',
      // The JSON editor, under the accordions.
      '',
    ]);
    const ids = chatWidgetCatalog.flatMap((tab) => [tab.id, ...tab.accordions.map((a) => a.id)]);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]+$/);
    expect(new Set(chatWidgetCatalog.map((tab) => tab.id)).size).toBe(chatWidgetCatalog.length);
  });

  it('places each of the old form’s 341 configuration paths once', () => {
    const paths = rows.flatMap((row) => [...row.paths]);
    expect(paths).toHaveLength(341);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('has one field for every setting the embed reads, and none for anything else', () => {
    expect(Object.keys(widgetFieldSpecs).sort()).toEqual([...WIDGET_FIELDS].sort());
    for (const [key, spec] of Object.entries(widgetFieldSpecs)) expect(spec.key, key).toBe(key);
  });

  it('makes every setting the embed reads editable in exactly one row', () => {
    const keys = rows.flatMap((row) => [...(row.keys ?? [])]);
    expect([...keys].sort()).toEqual([...WIDGET_FIELDS].sort());
  });

  it('maps looks to canonical tokens only', () => {
    const canonical = new Set<string>(canonicalTokenNames);
    const tokens = rows.flatMap((row) => [...(row.tokens ?? [])]);
    expect(tokens.length).toBeGreaterThan(100);
    expect(tokens.filter((token) => !canonical.has(token))).toEqual([]);
  });

  it('says why a row is not a setting here', () => {
    for (const row of rows) {
      const where = `${row.label} (${row.paths.join(', ')})`;
      // Every row is something: a setting, a token, a reason, or the snippet.
      expect(Boolean(row.keys || row.tokens || row.status || row.snippet), where).toBe(true);
      if (row.status === 'component' || row.status === 'dropped' || row.status === 'note') expect(row.note, where).toBeTruthy();
      if (row.status && row.status !== 'note') {
        expect(row.keys, where).toBeUndefined();
        expect(row.tokens, where).toBeUndefined();
      }
    }
    // What only the chat backend can do stays visible, never editable.
    const backend = rows.filter((row) => row.status === 'backend').flatMap((row) => [...row.paths]);
    expect(backend).toEqual(expect.arrayContaining(['messages.offline', 'features.voiceCallAgents', 'notification.enabled', 'chatWindow.agentAvatarUrl']));
    // Its features' switches are settings already, carried in the snippet for when it lands.
    const pathOf = (key: string) => rows.find((row) => row.keys?.includes(key))?.paths ?? [];
    expect(pathOf('voiceCall')).toEqual(['features.voiceCallMaster']);
    expect(pathOf('prechat')).toEqual(['forms.preChat.enabled', 'forms.preChat.selectedForm']);
    expect(pathOf('typingIndicator')).toEqual(['chatWindow.typingIndicator']);
    expect(pathOf('welcomeTeam')).toEqual(['chatWindow.welcome.avatars']);
    expect(rows.filter((row) => row.snippet)).toHaveLength(1);
  });

});
