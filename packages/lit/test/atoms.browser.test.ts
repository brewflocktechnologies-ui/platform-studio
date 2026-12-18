// Atoms: ds-button, ds-icon-button, ds-input, ds-textarea, ds-select, ds-card, ds-typing-indicator, ds-icon, ds-badge,
// ds-status-dot, ds-spinner, ds-tooltip, ds-menu-item.
import { describe, expect, it, vi } from 'vitest';
import { commands, page, userEvent } from '@vitest/browser/context';
import '../src/define';
import { iconNames, type DsBadge, type DsButton, type DsCard, type DsIcon, type DsIconButton, type DsInput, type DsMenuItem, type DsSelect, type DsTextarea, type DsTooltip } from '../src';
import { expectTokenDriven, mount, part, rgb, settle, systemTokens } from './fixture';

const tokens = systemTokens('default', 'light');

describe('ds-button', () => {
  it('exposes a native button named by its label, styled by the variant tokens', async () => {
    await mount('<ds-button variant="primary">Save</ds-button>');
    const button = page.getByRole('button', { name: 'Save' });
    await expect.element(button).toBeVisible();
    const control = button.element() as HTMLButtonElement;
    expect(control.localName).toBe('button');
    expect(getComputedStyle(control).backgroundColor).toBe(rgb(tokens['color.brand.background']));
    expect(getComputedStyle(control).color).toBe(rgb(tokens['color.foreground.on-brand']));
  });

  it('defaults to secondary / medium and type="button"', async () => {
    const host = await mount<DsButton>('<ds-button>Cancel</ds-button>');
    expect(host.variant).toBe('secondary');
    expect(host.size).toBe('medium');
    expect(host.type).toBe('button');
    const control = part(host, 'control');
    expect(getComputedStyle(control).borderColor).toBe(rgb(tokens['color.stroke.1']));
    expect(getComputedStyle(control).minHeight).toBe(tokens['size.control-height']);
  });

  it('is reachable with Tab (focus delegates to the inner button) and activates with Enter and Space', async () => {
    const host = await mount<DsButton>('<ds-button>Go</ds-button>');
    const onClick = vi.fn();
    host.addEventListener('click', onClick);
    await userEvent.tab();
    expect(document.activeElement).toBe(host);
    expect(host.shadowRoot!.activeElement).toBe(part(host, 'control'));
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it('submits and resets its form, and contributes nothing when disabled by a fieldset', async () => {
    const form = await mount<HTMLFormElement>(`
      <form>
        <fieldset>
          <input name="q" value="initial" />
          <ds-button type="submit">Send</ds-button>
          <ds-button type="reset">Reset</ds-button>
        </fieldset>
      </form>`);
    const onSubmit = vi.fn((e: SubmitEvent) => e.preventDefault());
    form.addEventListener('submit', onSubmit);
    const [submit, reset] = form.querySelectorAll<DsButton>('ds-button');
    expect(submit.form).toBe(form);

    await userEvent.click(page.getByRole('button', { name: 'Send' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);

    form.querySelector('input')!.value = 'changed';
    reset.click(); // programmatic click behaves like a native button
    expect(form.querySelector('input')!.value).toBe('initial');

    form.querySelector('fieldset')!.disabled = true;
    await settle(form);
    expect(part<HTMLButtonElement>(submit, 'control').disabled).toBe(true);
    submit.click();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('disabled uses the disabled tokens and blocks activation', async () => {
    const host = await mount<DsButton>('<ds-button variant="primary" disabled>Save</ds-button>');
    const onClick = vi.fn();
    host.addEventListener('click', onClick);
    host.click();
    expect(onClick).not.toHaveBeenCalled();
    const control = part(host, 'control');
    expect(getComputedStyle(control).backgroundColor).toBe(rgb(tokens['color.background.disabled']));
    expect(getComputedStyle(control).color).toBe(rgb(tokens['color.foreground.disabled']));
  });

  it('full-width stretches to its container; small uses the small type ramp', async () => {
    const wrapper = await mount<HTMLDivElement>(
      '<div style="inline-size: 30em"><ds-button full-width>Wide</ds-button><ds-button size="small">S</ds-button></div>',
    );
    const [wide, small] = wrapper.querySelectorAll<DsButton>('ds-button');
    expect(wide.getBoundingClientRect().width).toBe(wrapper.getBoundingClientRect().width);
    expect(getComputedStyle(part(small, 'control')).fontSize).toBe(tokens['font.size.200']);
  });

  it('renders an icon slot only when used, and is icon-only without a label', async () => {
    const host = await mount<DsButton>('<ds-button aria-hidden="true"><svg slot="icon"></svg></ds-button>');
    expect(part(host, 'icon').hidden).toBe(false);
    expect(part(host, 'control').classList.contains('icon-only')).toBe(true);
  });

  it('reports expanded state as aria-expanded only when set', async () => {
    const host = await mount<DsButton>('<ds-button>Menu</ds-button>');
    expect(part(host, 'control').hasAttribute('aria-expanded')).toBe(false);
    host.expanded = true;
    await host.updateComplete;
    expect(part(host, 'control').getAttribute('aria-expanded')).toBe('true');
  });
});

describe('ds-icon-button', () => {
  it('is named by its label and hides the icon from assistive technology', async () => {
    await mount('<ds-icon-button label="Close"><svg></svg></ds-icon-button>');
    const button = page.getByRole('button', { name: 'Close' });
    await expect.element(button).toBeVisible();
    expect(part((button.element().getRootNode() as ShadowRoot).host, 'icon').getAttribute('aria-hidden')).toBe('true');
  });

  it('logs an error when the required label is missing', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const host = await mount<DsIconButton>('<ds-icon-button><svg></svg></ds-icon-button>');
    expect(error).toHaveBeenCalledWith(expect.stringContaining('needs a non-empty `label`'), host);
    error.mockRestore();
  });
});

describe.each([
  ['ds-input', 'input'],
  ['ds-textarea', 'textarea'],
] as const)('%s', (tag, native) => {
  it('is named by its own label, which focuses the control', async () => {
    const host = await mount<DsInput>(`<${tag} label="Email" required></${tag}>`);
    const field = page.getByRole('textbox', { name: 'Email' });
    await expect.element(field).toBeVisible();
    expect(field.element().localName).toBe(native);
    part(host, 'label').click();
    expect(host.shadowRoot!.activeElement).toBe(field.element());
    // The required marker is visual only.
    expect(part(host, 'label').querySelector('.required')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('describes the control by its hint, then by its error (aria-invalid)', async () => {
    const host = await mount<DsInput>(`<${tag} label="Name" hint="As on your passport"></${tag}>`);
    const control = part(host, 'control');
    expect(control.getAttribute('aria-describedby')).toBe('hint');
    expect(control.hasAttribute('aria-invalid')).toBe(false);
    await expect.element(page.getByRole('textbox', { name: 'Name' })).toHaveAccessibleDescription('As on your passport');

    host.error = 'Required';
    await host.updateComplete;
    expect(control.getAttribute('aria-describedby')).toBe('error');
    expect(control.getAttribute('aria-invalid')).toBe('true');
    expect(part(host, 'error').getAttribute('role')).toBe('alert');
    expect(host.shadowRoot!.querySelector('#hint')).toBeNull();
    expect(getComputedStyle(control).borderTopColor).toBe(rgb(tokens['color.status.danger.border']));
    expect(host.checkValidity()).toBe(false);
    expect(host.validationMessage).toBe('Required');
  });

  it('participates in forms: value, required validity, reset to the default, restore', async () => {
    const form = await mount<HTMLFormElement>(`<form><${tag} label="City" name="city" value="Oslo" required></${tag}></form>`);
    const host = form.querySelector<DsInput>(tag)!;
    expect(host.form).toBe(form);
    expect(new FormData(form).get('city')).toBe('Oslo');

    await userEvent.clear(page.getByRole('textbox', { name: 'City' }));
    await settle(form);
    expect(host.value).toBe('');
    expect(host.validity.valueMissing).toBe(true);
    expect(form.checkValidity()).toBe(false);

    await userEvent.type(page.getByRole('textbox', { name: 'City' }), 'Lima');
    await settle(form);
    expect(new FormData(form).get('city')).toBe('Lima');
    expect(form.checkValidity()).toBe(true);

    form.reset();
    await settle(form);
    expect(host.value).toBe('Oslo');
    expect((part(host, 'control') as HTMLInputElement).value).toBe('Oslo');

    host.formStateRestoreCallback('Kyiv');
    await settle(form);
    expect(new FormData(form).get('city')).toBe('Kyiv');
  });

  it('is disabled by a disabled fieldset, and is then left out of the form data', async () => {
    const form = await mount<HTMLFormElement>(`<form><fieldset><${tag} label="Note" name="note" value="x"></${tag}></fieldset></form>`);
    const host = form.querySelector<DsInput>(tag)!;
    form.querySelector('fieldset')!.disabled = true;
    await settle(form);
    expect((part(host, 'control') as HTMLInputElement).disabled).toBe(true);
    expect(new FormData(form).has('note')).toBe(false);
    expect(getComputedStyle(part(host, 'label')).color).toBe(rgb(tokens['color.foreground.disabled']));
  });

  it('re-dispatches composed ds-input / ds-change events with the value', async () => {
    const host = await mount<DsInput>(`<${tag} label="Search"></${tag}>`);
    const onInput = vi.fn();
    const onChange = vi.fn();
    document.addEventListener('ds-input', (e) => onInput((e as CustomEvent).detail));
    document.addEventListener('ds-change', (e) => onChange((e as CustomEvent).detail), { once: true });
    await userEvent.type(page.getByRole('textbox', { name: 'Search' }), 'ab');
    expect(onInput).toHaveBeenLastCalledWith({ value: 'ab' });
    expect(onInput).toHaveBeenCalledTimes(2);
    part(host, 'control').dispatchEvent(new Event('change'));
    expect(onChange).toHaveBeenCalledWith({ value: 'ab' });
  });

  it('hide-label keeps the accessible name without showing the label', async () => {
    const host = await mount<DsInput>(`<${tag} label="Message" hide-label></${tag}>`);
    await expect.element(page.getByRole('textbox', { name: 'Message' })).toBeInTheDocument();
    expect(part(host, 'label').getBoundingClientRect().width).toBeLessThanOrEqual(1);
  });

  it('uses the input tokens for height, radius and the focus accent', async () => {
    const host = await mount<DsInput>(`<${tag} label="Focus me"></${tag}>`);
    const control = part(host, 'control');
    expect(getComputedStyle(control).borderRadius).toBe(tokens['radius.input']);
    expect(parseFloat(getComputedStyle(control).minHeight)).toBe(parseFloat(tokens['size.input-height']));
    host.focus();
    expect(host.shadowRoot!.activeElement).toBe(control);
    expect(getComputedStyle(control).borderBottomColor).toBe(rgb(tokens['color.brand.stroke']));
  });
});

describe.each(['ds-input', 'ds-textarea'] as const)('%s name', (tag) => {
  it('reflects a name set as a property, so the form submits the value under it', async () => {
    const form = await mount<HTMLFormElement>(`<form><${tag} label="City" value="Oslo"></${tag}></form>`);
    const host = form.querySelector<DsInput>(tag)!;
    host.name = 'city';
    await settle(form);
    expect(host.getAttribute('name')).toBe('city');
    const submitted = new Promise<FormData>((resolve) =>
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        resolve(new FormData(form, (e as SubmitEvent).submitter));
      }),
    );
    form.requestSubmit();
    expect((await submitted).get('city')).toBe('Oslo');
  });
});

describe('ds-input specifics', () => {
  it('Enter submits the owning form (implicit submission); Enter in a textarea does not', async () => {
    const form = await mount<HTMLFormElement>('<form><ds-input label="Search" name="q"></ds-input><ds-textarea label="Notes"></ds-textarea></form>');
    const onSubmit = vi.fn((e: Event) => e.preventDefault());
    form.addEventListener('submit', onSubmit);
    await userEvent.type(page.getByRole('textbox', { name: 'Notes' }), 'a{Enter}b');
    expect(onSubmit).not.toHaveBeenCalled();
    await userEvent.type(page.getByRole('textbox', { name: 'Search' }), 'shoes{Enter}');
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it('passes type and native constraints to the control', async () => {
    const host = await mount<DsInput>('<ds-input label="Email" type="email" value="nope"></ds-input>');
    const control = part<HTMLInputElement>(host, 'control');
    expect(control.type).toBe('email');
    expect(host.validity.typeMismatch).toBe(true);
  });
});

describe('ds-textarea specifics', () => {
  it('keeps newlines in its value', async () => {
    const host = await mount<DsTextarea>('<ds-textarea label="Notes"></ds-textarea>');
    await userEvent.type(page.getByRole('textbox', { name: 'Notes' }), 'a{Enter}b');
    expect(host.value).toBe('a\nb');
  });
});

describe('ds-card', () => {
  it('renders heading, subheading, body, actions and footer on the card tokens', async () => {
    const card = await mount<DsCard>(`<ds-card heading="Usage" subheading="This month">
      Body text
      <ds-button slot="actions">Edit</ds-button>
      <span slot="footer">Updated today</span>
    </ds-card>`);
    await expect.element(page.getByRole('heading', { name: 'Usage', level: 3 })).toBeVisible();
    await expect.element(page.getByText('This month')).toBeVisible();
    await expect.element(page.getByText('Updated today')).toBeVisible();
    const surface = part(card, 'card');
    expect(getComputedStyle(surface).backgroundColor).toBe(rgb(tokens['color.surface.card']));
    expect(getComputedStyle(surface).borderRadius).toBe(tokens['radius.surface']);
    expect(getComputedStyle(surface).boxShadow).not.toBe('none');
  });

  it('hides the header and footer regions when empty, and padding="none" removes body padding', async () => {
    const card = await mount<DsCard>('<ds-card padding="none">Only body</ds-card>');
    expect((card.shadowRoot!.querySelector('.header') as HTMLElement).hidden).toBe(true);
    expect((card.shadowRoot!.querySelector('.footer') as HTMLElement).hidden).toBe(true);
    expect(getComputedStyle(card.shadowRoot!.querySelector('.body')!).paddingTop).toBe('0px');
  });
});

describe('ds-typing-indicator', () => {
  it('announces a status and animates only without reduced motion', async () => {
    const indicator = await mount('<ds-typing-indicator label="Ada is typing"></ds-typing-indicator>');
    await expect.element(page.getByRole('status')).toHaveTextContent('Ada is typing');
    const dot = indicator.shadowRoot!.querySelector('.dot')!;
    expect(getComputedStyle(dot).animationName).toBe('none');
    await commands.emulateMedia({ reducedMotion: 'no-preference' });
    expect(getComputedStyle(dot).animationName).toBe('pulse');
    await commands.emulateMedia({ reducedMotion: 'reduce' });
  });
});

describe('ds-icon', () => {
  it('draws every registered glyph at 1em in the current colour, decorative unless labelled', async () => {
    for (const name of iconNames) {
      const wrapper = await mount(`<span style="font-size: 20px"><ds-icon name="${name}"></ds-icon></span>`);
      const svg = part(wrapper.firstElementChild!, 'svg');
      expect(svg.getAttribute('aria-hidden'), name).toBe('true');
      expect(svg.getBoundingClientRect().width, name).toBe(20);
      expect(svg.querySelector('path, circle, rect'), name).not.toBeNull();
    }
    await mount('<ds-icon name="phone" label="Call"></ds-icon>');
    await expect.element(page.getByRole('img', { name: 'Call' })).toBeVisible();
  });

  it('renders nothing for an unknown name and mirrors directional glyphs in RTL', async () => {
    const unknown = await mount<DsIcon>('<ds-icon name="nope"></ds-icon>');
    expect(unknown.shadowRoot!.querySelector('svg')).toBeNull();
    const send = await mount<DsIcon>('<ds-icon name="send"></ds-icon>', { dir: 'rtl' });
    expect(getComputedStyle(part(send, 'svg')).transform).toBe('matrix(-1, 0, 0, 1, 0, 0)');
    const ltr = await mount<DsIcon>('<ds-icon name="send"></ds-icon>');
    expect(getComputedStyle(part(ltr, 'svg')).transform).toBe('none');
  });
});

describe('ds-badge', () => {
  it('shows the count capped at max, reads the label, and renders nothing at zero', async () => {
    const badge = await mount<DsBadge>('<ds-badge count="120" label="120 unread messages"></ds-badge>');
    expect(part(badge, 'badge').textContent).toBe('99+');
    expect(part(badge, 'badge').getAttribute('aria-hidden')).toBe('true');
    await expect.element(page.getByText('120 unread messages')).toBeInTheDocument();
    badge.count = 0;
    await settle(badge.parentElement!);
    expect(badge.shadowRoot!.querySelector('[part="badge"]')).toBeNull();
  });

  it('takes its tone from status and brand tokens (tenant check)', async () => {
    const brand = await expectTokenDriven('<ds-badge count="3" tone="brand"></ds-badge>', 'badge', 'background-color', 'color.brand.background');
    const foreground = await expectTokenDriven('<ds-badge count="3"></ds-badge>', 'badge', 'color', 'color.status.danger.foreground');
    const background = await expectTokenDriven('<ds-badge count="3"></ds-badge>', 'badge', 'background-color', 'color.status.danger.background');
    for (const [first, second] of [brand, foreground, background]) expect(first).not.toBe(second);
  });

  it('pulses at most three times (no automatic motion longer than five seconds)', async () => {
    const badge = await mount<DsBadge>('<ds-badge count="3" pulse></ds-badge>');
    await commands.emulateMedia({ reducedMotion: 'no-preference' });
    expect(getComputedStyle(part(badge, 'badge')).animationIterationCount).toBe('3');
    await commands.emulateMedia({ reducedMotion: 'reduce' });
  });
});

describe('ds-status-dot', () => {
  it('is decorative unless labelled, and online uses the presence token (tenant check)', async () => {
    const dot = await mount('<ds-status-dot></ds-status-dot>');
    expect(part(dot, 'dot').getAttribute('aria-hidden')).toBe('true');
    await mount('<ds-status-dot status="away" label="Away"></ds-status-dot>');
    await expect.element(page.getByRole('img', { name: 'Away' })).toBeVisible();
    await expectTokenDriven('<ds-status-dot status="online"></ds-status-dot>', 'dot', 'background-color', 'color.status.presence');
  });
});

describe('ds-spinner', () => {
  it('announces its label, stays still under reduced motion, and draws in the brand colour (tenant check)', async () => {
    const spinner = await mount('<ds-spinner label="Connecting"></ds-spinner>');
    await expect.element(page.getByRole('status')).toHaveTextContent('Connecting');
    expect(getComputedStyle(part(spinner, 'spinner')).animationName).toBe('none');
    await expectTokenDriven('<ds-spinner></ds-spinner>', 'spinner', 'border-top-color', 'color.brand.background');
  });
});

describe('ds-tooltip', () => {
  it('opens on hover and focus, closes on Escape, and describes the wrapped element', async () => {
    const tooltip = await mount<DsTooltip>('<ds-tooltip text="Start a chat"><button>Chat</button></ds-tooltip>');
    const button = tooltip.querySelector('button')!;
    expect(button.ariaDescription).toBe('Start a chat');
    expect(part(tooltip, 'tooltip').getAttribute('role')).toBe('tooltip');
    expect(tooltip.open).toBe(false);
    await userEvent.hover(button);
    expect(tooltip.open).toBe(true);
    await userEvent.unhover(button);
    expect(tooltip.open).toBe(false);
    button.focus();
    expect(tooltip.open).toBe(true);
    await userEvent.keyboard('{Escape}');
    expect(tooltip.open).toBe(false);
    tooltip.text = 'Open chat';
    await settle(tooltip.parentElement!);
    expect(button.ariaDescription).toBe('Open chat');
  });

  it('stays as set with trigger="manual", and is painted with inverse text tokens (tenant check)', async () => {
    const tooltip = await mount<DsTooltip>('<ds-tooltip text="Hi!" trigger="manual" open><span>x</span></ds-tooltip>');
    await userEvent.hover(tooltip.querySelector('span')!);
    await userEvent.unhover(tooltip.querySelector('span')!);
    expect(tooltip.open).toBe(true);
    const markup = '<ds-tooltip text="Hi" trigger="manual" open><span>x</span></ds-tooltip>';
    await expectTokenDriven(markup, 'tooltip', 'background-color', 'color.foreground.1');
    await expectTokenDriven(markup, 'tooltip', 'color', 'color.surface.card');
  });

  it('draws an arrow outside the bubble, toward the wrapped element', async () => {
    const tooltip = await mount<DsTooltip>('<ds-tooltip text="Hi" trigger="manual" open arrow placement="top"><span>x</span></ds-tooltip>');
    const bubble = part(tooltip, 'tooltip');
    const arrow = getComputedStyle(bubble, '::after');
    expect(arrow.content).not.toBe('none');
    expect(arrow.backgroundColor).toBe(rgb(systemTokens('default', 'light')['color.foreground.1']));
    expect(arrow.top).toBe(`${bubble.getBoundingClientRect().height}px`);
    tooltip.arrow = false;
    await settle(tooltip.parentElement!);
    expect(getComputedStyle(bubble, '::after').content).toBe('none');
  });

  it('takes its tone, outline, shape, size and elevation from tokens (tenant check)', async () => {
    const at = (attrs: string) => `<ds-tooltip text="Hi" trigger="manual" open arrow placement="start" ${attrs}><span>x</span></ds-tooltip>`;
    await expectTokenDriven(at('tone="surface"'), 'tooltip', 'background-color', 'color.surface.card');
    await expectTokenDriven(at('tone="surface"'), 'tooltip', 'color', 'color.foreground.1');
    await expectTokenDriven(at('tone="brand"'), 'tooltip', 'background-color', 'color.brand.background');
    await expectTokenDriven(at('tone="brand"'), 'tooltip', 'color', 'color.foreground.on-brand');
    await expectTokenDriven(at('tone="surface" outline'), 'tooltip', 'border-top-color', 'color.stroke.1');
    const t = systemTokens('default', 'light');
    const outlined = await mount<DsTooltip>(at('tone="surface" outline'));
    const bubble = part(outlined, 'tooltip');
    expect(getComputedStyle(bubble).borderTopWidth).toBe(t['stroke.width.thin']);
    // The arrow takes the stroke colour, so a light bubble keeps a visible pointer.
    expect(getComputedStyle(bubble, '::after').backgroundColor).toBe(rgb(t['color.stroke.1']));

    // A speech bubble: large corners, a small one nearest the launcher (at the block end, toward the inline end for `start`).
    const speech = part(await mount<DsTooltip>(at('shape="bubble"')), 'tooltip');
    expect(getComputedStyle(speech).borderStartStartRadius).toBe(t['radius.xlarge']);
    expect(getComputedStyle(speech).borderEndEndRadius).toBe(t['radius.small']);
    const end = part(await mount<DsTooltip>(at('shape="bubble"').replace('placement="start"', 'placement="end"')), 'tooltip');
    expect(getComputedStyle(end).borderEndStartRadius).toBe(t['radius.small']);
    expect(getComputedStyle(end).borderEndEndRadius).toBe(t['radius.xlarge']);
    expect(getComputedStyle(part(await mount<DsTooltip>(at('shape="pill"')), 'tooltip')).borderTopLeftRadius).toBe(t['radius.circular']);

    const medium = part(await mount<DsTooltip>(at('size="md"')), 'tooltip');
    expect(getComputedStyle(medium).fontSize).toBe(t['font.size.300']);
    expect(getComputedStyle(medium).paddingInlineStart).toBe(t['spacing.l']);
    expect(getComputedStyle(medium).paddingBlockStart).toBe(t['spacing.s']);

    const shadow = async (elevation: string) => getComputedStyle(part(await mount<DsTooltip>(at(`elevation="${elevation}"`)), 'tooltip')).boxShadow;
    expect(await shadow('none')).toBe('none');
    const shadows = await Promise.all(['low', 'medium', 'high'].map(shadow));
    expect(new Set(shadows).size).toBe(3);
    expect(shadows).not.toContain('none');
  });

  it('places start and end by text direction', async () => {
    const markup = '<ds-tooltip text="Hi" placement="end" trigger="manual" open><span>anchor</span></ds-tooltip>';
    const ltr = await mount<DsTooltip>(markup);
    const rtl = await mount<DsTooltip>(markup, { dir: 'rtl' });
    const offset = (t: DsTooltip) => part(t, 'tooltip').getBoundingClientRect().left - t.getBoundingClientRect().left;
    expect(offset(ltr)).toBeGreaterThan(0);
    expect(offset(rtl)).toBeLessThan(0);
  });

  it('keeps a short text on one line above or below an element narrower than the text, centred on it', async () => {
    for (const placement of ['top', 'bottom']) {
      const tooltip = await mount<DsTooltip>(`<ds-tooltip text="Chat with us today" placement="${placement}" trigger="manual" open><span>x</span></ds-tooltip>`);
      const bubble = part(tooltip, 'tooltip').getBoundingClientRect();
      const host = tooltip.getBoundingClientRect();
      const lineHeight = Number.parseFloat(getComputedStyle(part(tooltip, 'tooltip')).lineHeight);
      expect(bubble.width).toBeGreaterThan(host.width);
      expect(bubble.height).toBeLessThan(lineHeight * 2);
      expect(Math.abs(bubble.left + bubble.width / 2 - (host.left + host.width / 2))).toBeLessThan(1);
    }
  });
});

describe('ds-menu-item', () => {
  it('is a menuitem that selects on click, Enter and Space, and not while disabled', async () => {
    const item = await mount<DsMenuItem>(
      '<ds-menu-item value="download"><ds-icon slot="icon" name="download"></ds-icon>Download transcript</ds-menu-item>',
    );
    const onSelect = vi.fn();
    item.addEventListener('ds-select', (e) => onSelect((e as CustomEvent).detail));
    const role = page.getByRole('menuitem', { name: 'Download transcript' });
    await expect.element(role).toBeInTheDocument();
    expect(item.tabIndex).toBe(-1);
    await role.click();
    item.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    expect(onSelect).toHaveBeenCalledTimes(3);
    expect(onSelect).toHaveBeenLastCalledWith({ value: 'download' });
    item.disabled = true;
    await settle(item.parentElement!);
    item.select();
    expect(onSelect).toHaveBeenCalledTimes(3);
  });

  it('defaults the value to its text and highlights on focus with a token (tenant check)', async () => {
    const item = await mount<DsMenuItem>('<ds-menu-item>Sounds</ds-menu-item>');
    const onSelect = vi.fn();
    item.addEventListener('ds-select', (e) => onSelect((e as CustomEvent).detail));
    item.select();
    expect(onSelect).toHaveBeenCalledWith({ value: 'Sounds' });
    await expectTokenDriven('<ds-menu-item>Sounds</ds-menu-item>', 'item', 'color', 'color.foreground.1');
    for (const system of ['default', 'alt']) {
      const focused = await mount<DsMenuItem>('<ds-menu-item>Sounds</ds-menu-item>', { system });
      focused.focus();
      expect(getComputedStyle(part(focused, 'item')).backgroundColor).toBe(rgb(systemTokens(system, 'light')['color.background.1-hover']));
    }
  });
});

describe('ds-select', () => {
  const options = [
    { value: 'billing', label: 'Billing' },
    { value: 'sales', label: 'Sales' },
    { value: 'legacy', label: 'Legacy', disabled: true },
  ];

  it('is a labelled combobox that submits its value with the form and fires ds-input', async () => {
    const form = await mount<HTMLFormElement>('<form><ds-select name="topic" label="Topic"></ds-select></form>');
    const select = form.querySelector<DsSelect>('ds-select')!;
    select.options = options;
    await settle(form);
    expect(select.value).toBe('billing');
    expect(new FormData(form).get('topic')).toBe('billing');
    const onInput = vi.fn();
    select.addEventListener('ds-input', (e) => onInput((e as CustomEvent).detail));
    await userEvent.selectOptions(page.getByRole('combobox', { name: 'Topic' }).element(), 'sales');
    expect(onInput).toHaveBeenCalledWith({ value: 'sales' });
    await settle(form);
    expect(new FormData(form).get('topic')).toBe('sales');
    form.reset();
    await settle(form);
    expect(select.value).toBe('billing');
  });

  it('with a placeholder and required, is invalid until chosen; errors are wired to the control', async () => {
    const select = await mount<DsSelect>('<ds-select label="Topic" placeholder="Choose a topic" required></ds-select>');
    select.options = options;
    await settle(select.parentElement!);
    expect(select.value).toBe('');
    expect(select.checkValidity()).toBe(false);
    select.error = 'Choose a topic';
    await settle(select.parentElement!);
    const control = part<HTMLSelectElement>(select, 'control');
    expect(control.getAttribute('aria-invalid')).toBe('true');
    expect(control.getAttribute('aria-describedby')).toBe('error');
    expect(control.querySelector('option[value="legacy"]')!.hasAttribute('disabled')).toBe(true);
  });

  it('uses the field tokens and puts the chevron at the inline end (tenant check, RTL)', async () => {
    await expectTokenDriven('<ds-select label="Topic"></ds-select>', 'control', 'color', 'color.foreground.1');
    const chevronSide = async (dir: 'ltr' | 'rtl') => {
      const select = await mount<DsSelect>('<ds-select label="Topic"></ds-select>', { dir });
      const control = part(select, 'control').getBoundingClientRect();
      const chevron = select.shadowRoot!.querySelector('.chevron')!.getBoundingClientRect();
      return chevron.left - (control.left + control.width / 2);
    };
    expect(await chevronSide('ltr')).toBeGreaterThan(0);
    expect(await chevronSide('rtl')).toBeLessThan(0);
  });
});
