/**
 * Every control of the old chat widget customisation form (`chatwidget-customization` in the chat
 * platform), in its old place: the form's tabs, the Appearance tab's accordions, their section cards
 * and rows, with the old configuration paths. Each row says what became of it here:
 *
 * - `keys`: settings the embed reads from the snippet's `data-*` (editable; `WIDGET_FIELDS` names);
 *   the Customisation page shows these rows only;
 * - `tokens`: canonical tokens of the tenant's design system (edited in the Studio, not here);
 * - `status`: why it is not a setting here: `component` (the Lit component has the option, the
 *   embed does not expose it yet), `backend` (needs the chat backend), `dropped` (not carried
 *   over, see `note`), or `note` (an explanation beside the settings or tokens above).
 *
 * `tokens` and `status` are the record of where every old path went (the catalogue test checks each
 * row has one). Mapping: docs/integration/chat-components.md ("Config keys become tokens").
 */

export type CatalogStatus = 'component' | 'backend' | 'dropped' | 'note';

export interface CatalogRow {
  label: string;
  /** The old form's configuration paths (or control ids for unbound controls). */
  paths: readonly string[];
  keys?: readonly string[];
  tokens?: readonly string[];
  status?: CatalogStatus;
  note?: string;
  /** The old Code Snippet tab's script: the snippet goes here. */
  snippet?: true;
}

export interface CatalogSection {
  title: string;
  description: string;
  rows: readonly CatalogRow[];
}

/** An Appearance accordion; the other tabs have one with an empty title (no accordion). */
export interface CatalogAccordion {
  id: string;
  title: string;
  sections: readonly CatalogSection[];
}

export interface CatalogTab {
  id: string;
  label: string;
  accordions: readonly CatalogAccordion[];
}

export const chatWidgetCatalog: readonly CatalogTab[] = [
  {
    id: 'appearance',
    label: 'Appearance',
    accordions: [
      {
        id: 'global-brand-and-theme-controls',
        title: 'Global Brand & Theme Controls',
        sections: [
          {
            title: 'Appearance Settings',
            description: '',
            rows: [
              { label: 'Layout Type', paths: ['chatbar.layout'], keys: ['trigger'] },
              { label: 'Website Theme Synchronization', paths: ['useWebsiteTheme'], status: 'dropped', note: 'The design system is the theme: the widget always uses the tenant’s published tokens.' },
              { label: 'Widget Accent Color', paths: ['global-accent-color-pick', 'accentColor'], tokens: ['color.brand.background', 'color.brand.background-hover', 'color.brand.background-pressed'] },
              { label: 'Client / Brand Name', paths: ['clientName'], keys: ['brand'] },
              { label: 'Primary Agent Name', paths: ['agentName'], keys: ['agentName'] },
              { label: 'Agent status', paths: [], keys: ['presence'] },
            ],
          },
        ],
      },
      {
        id: 'floating-greet-card-details',
        title: 'Floating Greet Card Details',
        sections: [
          {
            title: 'Timing & Display Behavior',
            description: 'Control when and how smoothly the greeting popup appears to site visitors.',
            rows: [
              { label: 'Appearance Delay (seconds)', paths: ['greetWindow.openingTimeAfterInitialLoadSec'], keys: ['greetDelay'] },
              { label: 'Fade-In Speed (seconds)', paths: ['greetWindow.animationOpeningSec'], tokens: ['motion.duration.slow', 'motion.easing.emphasized'] },
              { label: 'Fade-Out Speed (seconds)', paths: ['greetWindow.animationClosingSec'], tokens: ['motion.duration.slow', 'motion.easing.emphasized'] },
              { label: 'Bottom Clearance Gap (px)', paths: ['greetWindow.spacing'], status: 'dropped', note: 'Not carried over: the loader docks the launcher and the chat window in the page corner.' },
            ],
          },
          {
            title: 'Card Container & Styling',
            description: 'Customize card background fill color, width, corner roundness, drop shadow, and cushioning.',
            rows: [
              { label: 'Card Background Fill', paths: ['greet-bg-color-pick', 'greetWindow.backgroundColor'], tokens: ['color.surface.card'] },
              { label: 'Card Width (px)', paths: ['greetWindow.width'], status: 'dropped', note: 'Pixel sizes and offsets are not carried over: sizes come from the design system.' },
              { label: 'Corner Smoothness (px)', paths: ['greetWindow.borderRadius'], tokens: ['radius.xlarge'] },
              { label: 'Elevation Shadow & Opacity', paths: ['greetWindow.boxShadow'], tokens: ['shadow.16'] },
              { label: 'Inner Space Cushion (px)', paths: ['greetWindow.padding'], tokens: ['spacing.xl'] },
            ],
          },
          {
            title: 'Visual Badge & Media',
            description: 'Select and customize an Icon symbol, uploaded Custom Image, or SVG graphic.',
            rows: [
              { label: 'Header Media Type', paths: ['greetWindow.iconType'], status: 'note', note: 'An icon from the registry; a custom image or SVG is not carried over.' },
              { label: 'Visual Alignment', paths: ['greetWindow.iconAlign'], keys: ['greetMediaAlign'] },
              { label: 'Icon Symbol Name', paths: ['greetWindow.lucideIcon'], keys: ['greetIcon'] },
              { label: 'Greeting default icon', paths: [], keys: ['iconSparkles'] },
              { label: 'Icon Graphic Size (px)', paths: ['greetWindow.iconSize'], keys: ['greetMediaSize'] },
              { label: 'Icon Symbol Color', paths: ['greet-icon-color-pick', 'greetWindow.iconColor'], tokens: ['color.brand.foreground'] },
              { label: 'Eye-Catcher Motion Animation', paths: ['greetWindow.iconAnimation'], keys: ['greetMediaMotion'] },
              { label: 'Motion Loop Duration (seconds)', paths: ['greetWindow.iconAnimationDuration'], tokens: ['motion.duration.attention'] },
              { label: 'Custom Image Web URL', paths: ['greetWindow.imageUrl'], keys: ['greetImage'] },
              { label: 'Image Dimensions (Width x Height)', paths: ['greetWindow.imageWidth', 'greetWindow.imageHeight'], status: 'dropped', note: 'The image takes the icon’s size (Icon size), from the design system.' },
              { label: 'Image Margin Cushioning (px)', paths: ['greetWindow.imagePadding'], status: 'dropped', note: 'The space around the image is the design system’s spacing.' },
              { label: 'Custom SVG Markup / Code', paths: ['greetWindow.customSvg'], status: 'dropped', note: 'Not carried over: custom SVG markup in the configuration.' },
            ],
          },
          {
            title: 'Headline & Message Text',
            description: 'Draft the welcoming headline and detailed intro message shown to visitors.',
            rows: [
              { label: 'Greeting Headline Title', paths: ['greetWindow.title'], keys: ['greetHeading'] },
              { label: 'Headline Styling (Color & Size)', paths: ['greet-title-color-pick', 'greetWindow.titleColor', 'greetWindow.titleFontSize'], tokens: ['color.foreground.1', 'font.size.400'] },
              { label: 'Sub-Greeting Message', paths: ['greetWindow.description'], keys: ['greet'] },
              { label: 'Text alignment', paths: [], keys: ['greetTextAlign'] },
              { label: 'Dismiss button', paths: [], keys: ['greetDismissPlacement'] },
              { label: 'Body Message Styling (Color & Size)', paths: ['greet-desc-color-pick', 'greetWindow.descriptionColor', 'greetWindow.descriptionFontSize'], tokens: ['color.foreground.2', 'font.size.300'] },
            ],
          },
          {
            title: 'Interactive Quick Reply Bar',
            description: 'Enable visitors to type a message directly inside the card to start talking instantly.',
            rows: [
              { label: 'Quick Greet Input', paths: ['greetWindow.inputBox.enabled'], keys: ['greetInput'] },
              { label: 'Input Reveal Delay (seconds)', paths: ['greetWindow.inputBox.openingTimeAfterInitialLoadSec'], keys: ['greetInputDelay'] },
              { label: 'Input Reveal Speed (seconds)', paths: ['greetWindow.inputBox.animationOpeningSec'], tokens: ['motion.duration.slow'] },
              { label: 'Reply Bar Layout Style', paths: ['greetWindow.inputBox.layout'], keys: ['greetInputLayout'] },
              { label: 'Reply bar placement', paths: [], keys: ['greetInputPlacement'] },
              { label: 'Placeholder Prompt Text', paths: ['greetWindow.inputBox.placeholder'], keys: ['greetPlaceholder'] },
              { label: 'Input Bar Fill & Text Color', paths: ['greet-ib-bg-pick', 'greetWindow.inputBox.backgroundColor', 'greet-ib-text-pick', 'greetWindow.inputBox.textColor'], tokens: ['color.background.1', 'color.foreground.1'] },
              { label: 'Corner Smoothness (px)', paths: ['greetWindow.inputBox.borderRadius'], tokens: ['radius.circular'] },
              { label: 'Shadow Depth & Opacity', paths: ['greetWindow.inputBox.boxShadow'], tokens: ['shadow.8'] },
              { label: 'Action Button & Icon Color', paths: ['greet-ib-btn-pick', 'greetWindow.inputBox.buttonColor', 'greet-ib-btnicon-pick', 'greetWindow.inputBox.buttonIconColor'], tokens: ['color.brand.background', 'color.foreground.on-brand'] },
            ],
          },
        ],
      },
      {
        id: 'floating-bubble-button',
        title: 'Floating Bubble Button',
        sections: [
          {
            title: 'General Settings',
            description: 'Core size and display rules for the launcher bubble.',
            rows: [
              { label: 'Bubble Size (Width x Height)', paths: ['bubble.width', 'bubble.height'], keys: ['launcherSize'] },
              { label: 'Hide Bubble on Open', paths: ['bubble.hideOnOpen'], keys: ['launcherHideOnOpen'] },
              { label: 'Launcher icon', paths: [], keys: ['launcherIcon'] },
              { label: 'Chat bubble icon (the launcher’s and bar’s built-in icon)', paths: [], keys: ['iconChat'] },
              { label: 'Launcher image', paths: [], keys: ['launcherImage', 'launcherIconFill'] },
              { label: 'Icon while open', paths: [], keys: ['launcherOpenIcon'] },
            ],
          },
          {
            title: 'Appearance & Styling',
            description: 'Customize bubble fill, gradient, corner roundness, border, and outline ring.',
            rows: [
              { label: 'Bubble Background Color', paths: ['bubble-bg-color-pick', 'bubble.backgroundColor'], tokens: ['color.brand.background'] },
              { label: 'Gradient Background', paths: ['bubble.gradientType'], status: 'dropped', note: 'The launcher is a solid brand fill; the brand gradient tokens fill the welcome card.' },
              { label: 'Gradient Angle (deg)', paths: ['bubble.gradientAngle'], status: 'dropped', note: 'The launcher is a solid brand fill; the brand gradient tokens fill the welcome card.' },
              { label: 'Gradient Colors', paths: ['bubble-grad-start-pick', 'bubble-grad-start-text', 'bubble-grad-end-pick', 'bubble-grad-end-text'], status: 'dropped', note: 'The launcher is a solid brand fill; the brand gradient tokens fill the welcome card.' },
              { label: 'Corner Roundness (px)', paths: ['bubble.borderRadius.tl', 'bubble.borderRadius.tr', 'bubble.borderRadius.bl', 'bubble.borderRadius.br'], keys: ['launcherShape'] },
              { label: 'Border Width & Style', paths: ['bubble.border.width', 'bubble.border.style'], status: 'dropped', note: 'Not carried over: borders are the design system’s stroke tokens.' },
              { label: 'Border Color', paths: ['bubble-border-color-pick', 'bubble.border.color'], status: 'dropped', note: 'Not carried over: borders are the design system’s stroke tokens.' },
              { label: 'Outline Ring Enabled', paths: ['bubble.outlineRing.enabled'], keys: ['launcherRing'] },
              { label: 'Outline Ring Width & Color', paths: ['bubble.outlineRing.width', 'bubble.outlineRing.color'], tokens: ['color.brand.ring', 'stroke.width.thick'] },
            ],
          },
          {
            title: 'Effects & Shadows',
            description: 'Box shadow, inner glow, glassmorphism, and neon effects.',
            rows: [
              { label: 'No shadow', paths: [], keys: ['launcherFlat'], tokens: ['shadow.16'] },
              { label: 'Box Shadow Blur & Spread', paths: ['bubble.boxShadowBlur', 'bubble.boxShadowSpread'], tokens: ['shadow.16'] },
              { label: 'Box Shadow Offset (X, Y)', paths: ['bubble.boxShadowOffsetX', 'bubble.boxShadowOffsetY'], tokens: ['shadow.16'] },
              { label: 'Box Shadow Opacity', paths: ['bubble.boxShadowOpacity'], tokens: ['shadow.16'] },
              { label: 'Inner Shadow', paths: ['bubble.innerShadow.enabled'], status: 'dropped', note: 'Not carried over: the contrast gate cannot check text on a translucent or blurred surface.' },
              { label: 'Inner Shadow Blur & Opacity', paths: ['bubble.innerShadow.blur', 'bubble.innerShadow.opacity'], status: 'dropped', note: 'Not carried over: the contrast gate cannot check text on a translucent or blurred surface.' },
              { label: 'Glassmorphism', paths: ['bubble.glass.enabled'], status: 'dropped', note: 'Not carried over: the contrast gate cannot check text on a translucent or blurred surface.' },
              { label: 'Glass Blur & BG Opacity', paths: ['bubble.glass.blur', 'bubble.glass.bgOpacity'], status: 'dropped', note: 'Not carried over: the contrast gate cannot check text on a translucent or blurred surface.' },
              { label: 'Neon Glow Effect', paths: ['bubble.neon.enabled'], status: 'dropped', note: 'Not carried over: the contrast gate cannot check text on a translucent or blurred surface.' },
              { label: 'Neon Glow Color & Intensity', paths: ['bubble.neon.color', 'bubble.neon.intensity'], status: 'dropped', note: 'Not carried over: the contrast gate cannot check text on a translucent or blurred surface.' },
            ],
          },
          {
            title: 'Overlay Graphics',
            description: 'Decorative icon or image layered on top of the bubble fill.',
            rows: [
              { label: 'Overlay Type', paths: ['bubble.backgroundOverlayType'], status: 'dropped', note: 'Not carried over: background overlays and blend modes.' },
              { label: 'Lucide Icon Name', paths: ['bubble.backgroundLucideIcon'], status: 'dropped', note: 'Not carried over: background overlays and blend modes.' },
              { label: 'Icon Size & Color', paths: ['bubble.backgroundLucideSize', 'bubble.backgroundLucideColor'], status: 'dropped', note: 'Not carried over: background overlays and blend modes.' },
              { label: 'Icon Opacity', paths: ['bubble.backgroundLucideOpacity'], status: 'dropped', note: 'Not carried over: background overlays and blend modes.' },
              { label: 'Overlay Image URL', paths: ['bubble.backgroundImageUrl'], status: 'dropped', note: 'Not carried over: background overlays and blend modes.' },
              { label: 'Image Size & Opacity', paths: ['bubble.backgroundImageSize', 'bubble.backgroundImageOpacity'], status: 'dropped', note: 'Not carried over: background overlays and blend modes.' },
              { label: 'Blend Mode', paths: ['bubble.backgroundBlendMode'], status: 'dropped', note: 'Not carried over: background overlays and blend modes.' },
            ],
          },
          {
            title: 'Animations',
            description: 'Entrance motion, hover scaling, and idle attention loops.',
            rows: [
              { label: 'Entrance Type & Duration', paths: ['bubble.animation.type', 'bubble.animation.duration'], tokens: ['motion.duration.normal', 'motion.easing.emphasized'] },
              { label: 'Anim Delay & Hover Scale', paths: ['bubble.animation.delay', 'bubble.hoverScale'], tokens: ['motion.duration.normal', 'motion.easing.emphasized', 'motion.scale.hover'] },
              { label: 'Idle Animation Loop', paths: ['bubble.idleAnim.enabled'], status: 'note', note: 'On when an attention motion is chosen (Idle Anim Type & Amplitude).' },
              { label: 'Idle Anim Type & Amplitude', paths: ['bubble.idleAnim.type', 'bubble.idleAnim.amplitude'], keys: ['launcherAttention'] },
              { label: 'Idle Duration (ms)', paths: ['bubble.idleAnim.duration'], tokens: ['motion.duration.attention'] },
            ],
          },
          {
            title: 'Loading Dots',
            description: 'Styling for the three animated dots shown while connecting.',
            rows: [
              { label: 'Dots Color & Size', paths: ['bubble.dots.color', 'bubble.dots.size'], keys: ['launcherHoverDots'] },
              { label: 'Dots Spacing & Animation', paths: ['bubble.dots.spacing', 'bubble.dots.animation'], tokens: ['spacing.xxs', 'spacing.xs', 'motion.duration.loop', 'motion.duration.fast'] },
            ],
          },
          {
            title: 'Unread Badge',
            description: 'Notification counter pill shown on the bubble corner.',
            rows: [
              { label: 'Badge Position & Size', paths: ['bubble.badge.position', 'bubble.badge.size'], keys: ['badgePlacement'], note: 'The unread count comes with the chat backend; the badge’s size is the design system’s.' },
              { label: 'Badge Offset (X, Y)', paths: ['bubble.badge.offsetX', 'bubble.badge.offsetY'], status: 'dropped', note: 'The badge’s look comes from the design system; its place, tone and pulse are set above.' },
              { label: 'Badge Font Size & Weight', paths: ['bubble.badge.fontSize', 'bubble.badge.fontWeight'], status: 'dropped', note: 'The badge’s look comes from the design system; its place, tone and pulse are set above.' },
              { label: 'Badge BG & Text Color', paths: ['bubble.badge.backgroundColor', 'bubble.badge.textColor'], keys: ['badgeTone'], note: 'Each tone’s colours come from the design system.' },
              { label: 'Badge Border Width & Color', paths: ['bubble.badge.borderWidth', 'bubble.badge.borderColor'], status: 'dropped', note: 'The badge’s look comes from the design system; its place, tone and pulse are set above.' },
              { label: 'Badge Padding', paths: ['bubble.badge.padding'], status: 'dropped', note: 'The badge’s look comes from the design system; its place, tone and pulse are set above.' },
              { label: 'Badge Shadow & Animation', paths: ['bubble.badge.boxShadow', 'bubble.badge.animation'], keys: ['badgePulse'], note: 'The ring around the badge comes from the design system.' },
            ],
          },
          {
            title: 'Hover Tooltip',
            description: 'Contextual text bubble shown when hovering the launcher.',
            rows: [
              { label: 'Tooltip Enabled', paths: ['bubble.tooltip.enabled'], status: 'note', note: 'The hint is on when it has a text (Tooltip Hover Text).' },
              { label: 'Tooltip Hover Text', paths: ['bubble.tooltip.text'], keys: ['hint', 'hintTrigger'] },
              { label: 'Tooltip Position & Text Size', paths: ['bubble.tooltip.position', 'bubble.tooltip.fontSize'], keys: ['hintPlacement', 'hintSize'] },
              { label: 'Tooltip BG & Text Color', paths: ['bubble.tooltip.backgroundColor', 'bubble.tooltip.textColor'], keys: ['hintTone'] },
              { label: 'Tooltip Corner Roundness (px)', paths: ['bubble.tooltip.borderRadius.tl', 'bubble.tooltip.borderRadius.tr', 'bubble.tooltip.borderRadius.bl', 'bubble.tooltip.borderRadius.br'], keys: ['hintShape'] },
              { label: 'Tooltip Padding', paths: ['bubble.tooltip.padding'], status: 'note', note: 'Follows the hint size (Tooltip Position & Text Size).' },
              { label: 'Tooltip Shadow & Arrow', paths: ['bubble.tooltip.boxShadow', 'bubble.tooltip.arrowEnabled'], keys: ['hintElevation', 'hintArrow'] },
              { label: 'Tooltip Border Width & Color', paths: ['bubble.tooltip.borderWidth', 'bubble.tooltip.borderColor'], keys: ['hintOutline'] },
            ],
          },
          {
            title: 'Other icons you can pick',
            description: 'Not drawn unless you pick them as the launcher, chat bar or greeting icon (their registry names). Replace one here to change it wherever you picked it.',
            rows: [
              { label: 'Icon: alert-circle', paths: [], keys: ['iconAlertCircle'] },
              { label: 'Icon: bell', paths: [], keys: ['iconBell'] },
              { label: 'Icon: camera', paths: [], keys: ['iconCamera'] },
              { label: 'Icon: chat-lines', paths: [], keys: ['iconChatLines'] },
              { label: 'Icon: gift', paths: [], keys: ['iconGift'] },
              { label: 'Icon: heart', paths: [], keys: ['iconHeart'] },
              { label: 'Icon: help-circle', paths: [], keys: ['iconHelpCircle'] },
              { label: 'Icon: message-circle', paths: [], keys: ['iconMessageCircle'] },
              { label: 'Icon: plus', paths: [], keys: ['iconPlus'] },
              { label: 'Icon: star', paths: [], keys: ['iconStar'] },
              { label: 'Icon: volume', paths: [], keys: ['iconVolume'] },
            ],
          },
        ],
      },
      {
        id: 'chatbar-trigger-details',
        title: 'Chatbar Trigger Details',
        sections: [
          {
            title: 'General Settings',
            description: 'Core layout, size, and spacing of the chatbar launcher.',
            rows: [
              { label: 'Stacking Gap (px)', paths: ['chatbar.stackGap'], tokens: ['spacing.m'] },
              { label: 'Chatbar Size (Width x Height)', paths: ['chatbar.width', 'chatbar.height'], keys: ['chatbarSize'] },
              { label: 'Padding', paths: ['chatbar.padding'], tokens: ['spacing.s', 'spacing.l'] },
              { label: 'Inner Gap (px)', paths: ['chatbar.gap'], tokens: ['spacing.s'] },
              { label: 'Hide Chatbar on Open', paths: ['chatbar.hideOnOpen'], keys: ['chatbarHideOnOpen'] },
              { label: 'Bar text on one line', paths: [], keys: ['chatbarTruncate'] },
              { label: 'Zoom on hover', paths: [], keys: ['chatbarHoverZoom'] },
              { label: 'Icon motion', paths: [], keys: ['chatbarAttention'] },
            ],
          },
          {
            title: 'Appearance & Styling',
            description: 'Background, gradient, corner roundness, and outer shadow.',
            rows: [
              { label: 'Background Color', paths: ['chatbar-bg-color-pick', 'chatbar.bgColor'], tokens: ['color.brand.background', 'color.brand.background-hover'] },
              { label: 'Gradient Background', paths: ['chatbar.gradientEnabled'], keys: ['chatbarFill'] },
              { label: 'Gradient Type & Angle', paths: ['chatbar.gradientType', 'chatbar.gradientAngle'], tokens: ['gradient.brand.angle', 'color.brand.background-gradient-mid', 'color.brand.background-gradient-end'] },
              { label: 'Gradient Colors', paths: ['chatbar-grad-start-pick', 'chatbar-grad-start-text', 'chatbar-grad-end-pick', 'chatbar-grad-end-text'], tokens: ['color.brand.background', 'color.brand.background-gradient-mid', 'color.brand.background-gradient-end'] },
              { label: 'Corner Roundness (px)', paths: ['chatbar.borderRadius.tl', 'chatbar.borderRadius.tr', 'chatbar.borderRadius.bl', 'chatbar.borderRadius.br'], keys: ['chatbarShape'] },
              { label: 'Card colours', paths: [], keys: ['chatbarTone'] },
              { label: 'Card alignment', paths: [], keys: ['chatbarAlign'] },
              { label: 'Enable Outer Shadow', paths: ['chatbar.shadow'], keys: ['chatbarFlat'] },
            ],
          },
          {
            title: 'Text & Icons',
            description: 'Labels, typography, and iconography shown inside the chatbar.',
            rows: [
              { label: 'Button Text (Bar layout)', paths: ['chatbar.text'], keys: ['chatbarText'] },
              { label: 'Greeting Text (Card layout)', paths: ['chatbar.cardText'], keys: ['chatbarCardText'] },
              { label: 'Card call to action', paths: [], keys: ['chatbarCta'] },
              { label: 'Text Size & Letter Spacing', paths: ['chatbar.textSize', 'chatbar.letterSpacing'], tokens: ['font.size.300', 'font.weight.semibold'] },
              { label: 'Text Color', paths: ['chatbar.textColor'], tokens: ['color.foreground.on-brand'] },
              { label: 'Icon Type & Name', paths: ['chatbar.iconType', 'chatbar.lucideIcon'], keys: ['chatbarIcon'] },
              { label: 'Bar chevron icon (also the select arrow)', paths: [], keys: ['iconChevronDown'] },
              { label: 'Icon Color & Image URL', paths: ['chatbar.iconColor', 'chatbar.iconImageUrl'], keys: ['chatbarImage'], note: 'The icon’s colour comes from the design system.' },
              { label: 'Custom SVG Markup', paths: ['chatbar.customSvg'], status: 'dropped', note: 'Not carried over: custom SVG markup in the configuration.' },
              { label: 'Icon Size (Width x Height)', paths: ['chatbar.iconWidth', 'chatbar.iconHeight'], status: 'note', note: 'Follows the chat bar size (Chatbar Size).' },
              { label: 'Icon Fit & Opacity', paths: ['chatbar.iconFit', 'chatbar.iconOpacity'], status: 'dropped', note: 'The image is contained in the icon’s place, fully opaque.' },
              { label: 'Icon Blend Mode', paths: ['chatbar.iconBlend'], status: 'dropped', note: 'The image is drawn as it is, without blending.' },
            ],
          },
        ],
      },
      {
        id: 'chat-window-details',
        title: 'Chat Window Details',
        sections: [
          {
            title: 'General Settings',
            description: 'Identity and overall window dimensions.',
            rows: [
              { label: 'Window Size (Width x Height)', paths: ['chatWindow.widgetWidth', 'chatWindow.widgetHeight'], status: 'dropped', note: 'The loader sizes the chat window; Can be expanded switches it to the large size.' },
              { label: 'Expanded Width & Corner Roundness', paths: ['chatWindow.expandedWidth', 'chatWindow.widgetBorderRadius'], tokens: ['radius.xlarge'], status: 'note', note: 'The loader sizes the chat window; Can be expanded switches it to the large size.' },
              { label: 'Can be expanded', paths: [], keys: ['expandable'] },
            ],
          },
          {
            title: 'Header',
            description: 'Colors, typography, avatar, and status dot for the chat header bar.',
            rows: [
              { label: 'Header BG & Text Color', paths: ['chatWindow.headerBg', 'chatWindow.headerTextColor'], tokens: ['color.surface.raised', 'color.foreground.1', 'color.foreground.2'] },
              { label: 'Header Border Color & Padding', paths: ['chatWindow.headerBorderColor', 'chatWindow.headerPadding'], tokens: ['color.stroke.2', 'spacing.m', 'spacing.l'] },
              { label: 'Title & Subtitle Font Size', paths: ['chatWindow.headerTitleFontSize', 'chatWindow.headerSubtitleFontSize'], tokens: ['font.size.400', 'font.size.200'] },
              { label: 'Avatar BG & Text Color', paths: ['chatWindow.headerAvatarBg', 'chatWindow.headerAvatarColor'], tokens: ['color.brand.background', 'color.foreground.on-brand'] },
              { label: 'Close button icon (every close button)', paths: [], keys: ['iconClose'] },
              { label: 'Expand button icon', paths: [], keys: ['iconMaximize'] },
              { label: 'Collapse button icon', paths: [], keys: ['iconMinimize'] },
              { label: 'Options menu button icon', paths: [], keys: ['iconMoreHorizontal'] },
              { label: 'Online Dot Color & Size', paths: ['chatWindow.activeDot.color', 'chatWindow.activeDot.size'], tokens: ['color.status.presence'], status: 'note', note: 'Pixel sizes and offsets are not carried over: sizes come from the design system.' },
              { label: 'Animate Status Pulse', paths: ['chatWindow.activeDot.animate'], status: 'dropped', note: 'Not carried over: the status dot’s pulse never stops (WCAG 2.2.2).' },
            ],
          },
          {
            title: 'Chat Body',
            description: 'Background color of the scrollable message area.',
            rows: [
              { label: 'Chat Panel Background', paths: ['window-body-bg-pick', 'chatWindow.bodyBg'], tokens: ['color.surface.canvas'] },
            ],
          },
          {
            title: 'Visitor Message Bubbles',
            description: 'Styling for messages sent by the website visitor.',
            rows: [
              { label: 'Bubble BG & Text Color', paths: ['chatWindow.visitorBubbleBg', 'chatWindow.visitorBubbleColor'], tokens: ['color.message.own.background', 'color.message.own.foreground'] },
              { label: 'Font Size & Border Radius', paths: ['chatWindow.visitorBubbleFontSize', 'chatWindow.visitorBubbleBorderRadius'], tokens: ['font.size.300', 'radius.large', 'radius.small'] },
              { label: 'Bubble Padding', paths: ['chatWindow.visitorBubblePadding'], tokens: ['spacing.s', 'spacing.m'] },
            ],
          },
          {
            title: 'Agent Message Bubbles',
            description: 'Styling for messages sent by the support agent.',
            rows: [
              { label: 'Bubble BG & Text Color', paths: ['chatWindow.agentBubbleBg', 'chatWindow.agentBubbleColor'], tokens: ['color.message.other.background', 'color.message.other.foreground'] },
              { label: 'Border Color & Font Size', paths: ['chatWindow.agentBubbleBorderColor', 'chatWindow.agentBubbleFontSize'], tokens: ['color.stroke.2', 'font.size.300'] },
              { label: 'Bubble Padding', paths: ['chatWindow.agentBubblePadding'], tokens: ['spacing.s', 'spacing.m'] },
              { label: 'Bubble Border Radius', paths: ['chatWindow.agentBubbleBorderRadius'], tokens: ['radius.large', 'radius.small'] },
            ],
          },
          {
            title: 'Agent Avatar',
            description: "Appearance of the agent's profile picture next to messages.",
            rows: [
              { label: 'Avatar BG & Text Color', paths: ['chatWindow.agentAvatarBg', 'chatWindow.agentAvatarColor'], tokens: ['color.brand.background', 'color.foreground.on-brand'] },
              { label: 'Avatar Image URL', paths: ['chatWindow.agentAvatarUrl'], status: 'backend', note: 'The agent’s picture comes with the agent’s profile from the chat backend.' },
            ],
          },
          {
            title: 'Message Input',
            description: 'Composer colors, borders, focus glow, padding, and font size.',
            rows: [
              { label: 'Composer BG & Text Color', paths: ['chatWindow.inputBg', 'chatWindow.inputTextColor'], tokens: ['color.surface.raised', 'color.foreground.1'] },
              { label: 'Placeholder & Border Color', paths: ['chatWindow.inputPlaceholderColor', 'chatWindow.inputBorderColor'], keys: ['placeholder'], tokens: ['color.foreground.2', 'color.stroke.2'] },
              { label: 'Maximum message length', paths: [], keys: ['maxLength'] },
              { label: 'Focus Border Color', paths: ['chatWindow.inputFocusBorderColor'], tokens: ['color.focus.stroke-outer'] },
              { label: 'Focus Shadow Color & Opacity', paths: ['chatWindow.inputFocusShadow'], tokens: ['focus.width'] },
              { label: 'Input Border Radius & Font Size', paths: ['chatWindow.inputBorderRadius', 'chatWindow.textareaFontSize'], tokens: ['radius.input', 'font.size.300'] },
              { label: 'Input Padding', paths: ['chatWindow.inputPadding'], tokens: ['spacing.m'] },
              { label: 'Input Margin', paths: ['chatWindow.inputMargin'], tokens: ['spacing.s'] },
            ],
          },
          {
            title: 'Input Action Buttons',
            description: 'Styling for attach, emoji, and send buttons in the composer.',
            rows: [
              { label: 'Attach Button BG & Icon Color', paths: ['chatWindow.attachButtonBg', 'chatWindow.attachButtonColor'], tokens: ['color.background.1', 'color.foreground.2'] },
              { label: 'Emoji Icon Color & Send Icon Type', paths: ['chatWindow.emojiButtonColor', 'chatWindow.sendIconType'], keys: ['sendIcon'], tokens: ['color.foreground.2'] },
              { label: 'Emoji picker', paths: [], keys: ['emoji'] },
              { label: 'Attach button icon', paths: [], keys: ['iconPaperclip'] },
              { label: 'Emoji button icon', paths: [], keys: ['iconSmile'] },
              { label: 'Send button icon', paths: [], keys: ['iconSend'] },
              { label: 'Send button icon, arrow-up style', paths: [], keys: ['iconArrowUp'] },
              { label: 'Send Button (Active) BG & Color', paths: ['chatWindow.sendButtonBgActive', 'chatWindow.sendButtonColorActive'], tokens: ['color.brand.background', 'color.foreground.on-brand'] },
              { label: 'Send Button (Inactive) BG & Color', paths: ['chatWindow.sendButtonBgInactive', 'chatWindow.sendButtonColorInactive'], tokens: ['color.background.disabled', 'color.foreground.disabled'] },
            ],
          },
          {
            title: 'Footer',
            description: 'Footer colors, branding text, and powered-by link.',
            rows: [
              { label: 'Footer BG & Text Color', paths: ['chatWindow.footerBg', 'chatWindow.footerTextColor'], tokens: ['color.surface.raised', 'color.foreground.3'] },
              { label: 'Text Size & Padding Bottom', paths: ['chatWindow.footerFontSize', 'chatWindow.footerPaddingBottom'], tokens: ['font.size.200', 'spacing.xs'] },
              { label: 'Powered By Text', paths: ['chatWindow.poweredByText'], keys: ['poweredBy'] },
              { label: 'Powered By Link', paths: ['chatWindow.poweredByLink'], keys: ['poweredByLink'] },
              { label: 'Branding Text Color', paths: ['chatWindow.poweredByColor'], tokens: ['color.brand.foreground'] },
              { label: 'Branding Logo SVG', paths: ['chatWindow.poweredByLogo'], status: 'dropped', note: 'SVG markup is not carried over: it could run in the chat window. The footer is its text, with an optional link.' },
            ],
          },
          {
            title: 'Extras',
            description: 'Optional features: modern UI, typing indicator, attachments, and ticks.',
            rows: [
              { label: 'Modern UI Layout', paths: ['chatWindow.modernUi'], keys: ['consent'] },
              { label: 'Consent note icon', paths: [], keys: ['iconInfo'] },
              { label: 'Typing Indicator', paths: ['chatWindow.typingIndicator'], keys: ['typingIndicator'] },
              { label: 'Attachments Enabled', paths: ['chatWindow.attachmentsEnabled'], keys: ['attachments'] },
              { label: 'Image cropper rotate icon', paths: [], keys: ['iconRotate'] },
              { label: 'Chat status badge icon', paths: [], keys: ['iconMessageSquare'] },
              { label: 'Chat options menu', paths: [], keys: ['transcript'] },
              { label: 'Download transcript menu icon', paths: [], keys: ['iconDownload'] },
              { label: 'End chat menu icon', paths: [], keys: ['iconPower'] },
              { label: 'Send an image menu icon', paths: [], keys: ['iconImage'] },
              { label: 'Quick replies', paths: [], keys: ['quickReplies'] },
              { label: 'Message Ticks Enabled', paths: ['chatWindow.ticksEnabled'], keys: ['deliveryTicks'] },
              { label: 'Sent tick icon', paths: [], keys: ['iconCheck'] },
              { label: 'Delivered / read ticks icon', paths: [], keys: ['iconDoubleCheck'] },
              { label: 'Sent & Read Tick Color', paths: ['chatWindow.sentTickColor', 'chatWindow.readTickColor'], status: 'dropped', note: 'The ticks’ colours come from the design system.' },
            ],
          },
          {
            title: 'Widget Frame & Shadow',
            description: 'Outer shadow and border outline of the chat window frame.',
            rows: [
              { label: 'Shadow Blur & Color', paths: ['chatWindow.widgetShadowBlur', 'chatWindow.widgetShadowColor'], tokens: ['shadow.16'] },
              { label: 'Shadow Enabled', paths: ['chatWindow.widgetShadow'], keys: ['windowFlat'], tokens: ['shadow.16', 'shadow.8'], note: 'One switch for the frame and the welcome card.' },
              { label: 'Enable Border Outline', paths: ['chatWindow.widgetBorderEnabled'], tokens: ['stroke.width.thin', 'color.stroke.2'] },
              { label: 'Border Width & Color', paths: ['chatWindow.widgetBorderWidth', 'chatWindow.widgetBorderColor'], tokens: ['stroke.width.thin', 'color.stroke.2'] },
            ],
          },
          {
            title: 'End Chat Confirmation',
            description: 'Message and button styling for the end-chat modal.',
            rows: [
              { label: 'Confirmation Message', paths: ['chatWindow.endChatConfirmMessage'], keys: ['endChatMessage'] },
              { label: 'Confirm & Cancel Button Text', paths: ['chatWindow.endChatConfirmLabel', 'chatWindow.endChatCancelLabel'], keys: ['endChatConfirmLabel', 'endChatCancelLabel'] },
              { label: 'Modal BG & Message Color', paths: ['chatWindow.modalCardBg', 'chatWindow.modalMessageColor'], tokens: ['color.surface.card', 'color.foreground.1'] },
              { label: 'Modal Radius & Confirm Button BG', paths: ['chatWindow.modalBorderRadius', 'chatWindow.endChatConfirmBg'], tokens: ['radius.xlarge', 'color.brand.background', 'color.foreground.on-brand'] },
              { label: 'Confirm Text & Cancel Button BG', paths: ['chatWindow.endChatConfirmTextColor', 'chatWindow.endChatCancelBg'], tokens: ['color.brand.background', 'color.foreground.on-brand', 'color.background.1', 'color.foreground.1', 'color.stroke.1'] },
              { label: 'Cancel Text & Border Color', paths: ['chatWindow.endChatCancelTextColor', 'chatWindow.endChatCancelBorderColor'], tokens: ['color.background.1', 'color.foreground.1', 'color.stroke.1'] },
            ],
          },
        ],
      },
      {
        id: 'welcome-dashboard-details',
        title: 'Welcome Dashboard Details',
        sections: [
          {
            title: 'Appearance Settings',
            description: '',
            rows: [
              { label: 'Match the welcome card to the website theme', paths: ['chatWindow.welcome.useWebsiteTheme'], status: 'dropped', note: 'The design system is the theme: the welcome card always uses the tenant’s brand tokens.' },
            ],
          },
          {
            title: 'Card Styling & Layout',
            description: 'Layout style, background, border, blur, shadow, and padding of the welcome card.',
            rows: [
              { label: 'Card Layout', paths: ['chatWindow.welcome.cardLayout'], keys: ['welcomeLayout'] },
              { label: 'Card Border Radius (px)', paths: ['chatWindow.welcome.cardBorderRadius'], tokens: ['radius.xlarge', 'radius.large'] },
              { label: 'Card Background Color & Opacity', paths: ['welcome-card-bg-color-pick', 'welcome-card-bg-color-text', 'welcome-card-bg-opacity'], tokens: ['color.surface.card'], status: 'note', note: 'Not carried over: the contrast gate cannot check text on a translucent or blurred surface.' },
              { label: 'Card Border Details', paths: ['welcome-card-border-width', 'welcome-card-border-style', 'welcome-card-border-color-pick', 'welcome-card-border-color-text', 'welcome-card-border-opacity'], status: 'dropped', note: 'Not carried over: borders are the design system’s stroke tokens.' },
              { label: 'Card Blur (px)', paths: ['chatWindow.welcome.cardBlur'], status: 'dropped', note: 'Not carried over: the contrast gate cannot check text on a translucent or blurred surface.' },
              { label: 'Card Shadow Color & Opacity', paths: ['chatWindow.welcome.cardShadow'], tokens: ['shadow.16', 'shadow.8'] },
              { label: 'Card Padding', paths: ['chatWindow.welcome.cardPadding'], tokens: ['spacing.l'] },
              { label: 'Container Padding', paths: ['chatWindow.welcome.padding'], tokens: ['spacing.xl'] },
            ],
          },
          {
            title: 'Alignments',
            description: 'Horizontal alignment of the card, text, logo, and avatars.',
            rows: [
              { label: 'Card Align', paths: ['chatWindow.welcome.cardAlign'], keys: ['welcomeAlign'] },
              { label: 'Text Align', paths: ['chatWindow.welcome.textAlign'], status: 'note', note: 'Follows Card Align: the logo, the text and the avatars align together.' },
              { label: 'Logo Align', paths: ['chatWindow.welcome.logoAlign'], status: 'note', note: 'Follows Card Align: the logo, the text and the avatars align together.' },
              { label: 'Avatar Align', paths: ['chatWindow.welcome.avatarAlign'], status: 'note', note: 'Follows Card Align: the logo, the text and the avatars align together.' },
            ],
          },
          {
            title: 'Welcome Screen Texts',
            description: 'Headline, description, typography, and background style.',
            rows: [
              { label: 'Welcome Title Text', paths: ['chatWindow.welcome.title'], keys: ['welcomeHeading'] },
              { label: 'Logo icon', paths: [], keys: ['welcomeIcon'] },
              { label: 'Logo image', paths: [], keys: ['welcomeLogo'] },
              { label: 'Header Text Color & Title Size', paths: ['chatWindow.welcome.headerTextColor', 'chatWindow.welcome.titleFontSize'], keys: ['welcomeHeadingSize'], tokens: ['color.foreground.on-brand'] },
              { label: 'Limit lines', paths: [], keys: ['welcomeClamp'] },
              { label: 'Welcome Description', paths: ['chatWindow.welcome.description'], keys: ['welcomeDescription'] },
              { label: 'Subtext Color & Description Size', paths: ['chatWindow.welcome.subtextColor', 'chatWindow.welcome.descriptionFontSize'], tokens: ['color.foreground.on-brand', 'font.size.300'] },
              { label: 'Welcome Background Style', paths: ['welcome-bg-type', 'welcome-bg-angle', 'welcome-bg-solid-pick', 'welcome-bg-solid-text', 'welcome-bg-grad-start-pick', 'welcome-bg-grad-start-text', 'welcome-bg-grad-end-pick', 'welcome-bg-grad-end-text'], keys: ['welcomeFill', 'welcomeColors', 'welcomeTop', 'welcomeBottom', 'welcomeTopDark', 'welcomeBottomDark'], tokens: ['color.brand.background', 'color.brand.background-gradient-end'], note: 'The gradient always runs top to bottom, under a fixed layout of sheens and a wave; the angle is not carried over.' },
              { label: 'Footer Padding Bottom (px)', paths: ['chatWindow.welcome.footerPaddingBottom'], tokens: ['spacing.l'] },
            ],
          },
          {
            title: 'Online Agents Avatars',
            description: 'Profile images and border styling for the online agents stack.',
            rows: [
              { label: 'Avatar URLs (comma separated)', paths: ['chatWindow.welcome.avatars'], keys: ['welcomeTeam', 'welcomeTeamPhotos'], note: 'Separated by | rather than commas: a name may hold a comma.' },
              { label: 'Avatar Border Color', paths: ['chatWindow.welcome.avatarBorderColor'], tokens: ['color.surface.card'] },
            ],
          },
          {
            title: 'Start Conversation Button',
            description: 'Label, subtext, colors, padding, and icon styling of the CTA button.',
            rows: [
              { label: 'Button Text', paths: ['chatWindow.welcome.buttonText'], keys: ['welcomeStartLabel'] },
              { label: 'Start card heading', paths: [], keys: ['welcomeStartHeading'] },
              { label: 'Button Subtext', paths: ['chatWindow.welcome.buttonSubtext'], keys: ['welcomeReplyTime'] },
              { label: 'Button BG & Text Color', paths: ['chatWindow.welcome.buttonBg', 'chatWindow.welcome.buttonTextColor'], tokens: ['color.brand.background', 'color.foreground.on-brand'] },
              { label: 'Button Padding', paths: ['chatWindow.welcome.buttonPadding'], tokens: ['spacing.m'] },
              { label: 'Border Radius & Icon BG', paths: ['chatWindow.welcome.buttonBorderRadius', 'chatWindow.welcome.buttonIconBg'], tokens: ['radius.large', 'color.brand.background'] },
              { label: 'Button Icon Color', paths: ['chatWindow.welcome.buttonIconColor'], tokens: ['color.foreground.on-brand'] },
              { label: 'Start button icon', paths: [], keys: ['welcomeStartIcon'] },
            ],
          },
        ],
      },
      {
        id: 'appearance',
        title: '',
        sections: [
          {
            title: 'Appearance Settings',
            description: '',
            rows: [
              { label: 'JSON ready Format', paths: ['raw-json-textarea'], status: 'dropped', note: 'Not carried over: the snippet’s data-* attributes are the configuration (Code Snippet tab).' },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'layout',
    label: 'Layout',
    accordions: [
      {
        id: 'layout',
        title: '',
        sections: [
          {
            title: 'Layout Control & Master Toggles',
            description: '',
            rows: [
              { label: 'Greet Card Popup', paths: ['greetWindow.enabled'], status: 'note', note: 'The greeting is on when it has a headline or a message (Appearance, Floating Greet Card Details).' },
              { label: 'Welcome Dashboard', paths: ['chatWindow.welcome.enabled'], keys: ['welcome'] },
              { label: 'Launcher Style', paths: ['chatbar.enabled'], status: 'note', note: 'Choose the trigger in Appearance, Global Brand & Theme Controls: Layout Type (the launcher, the chat bar or the chat card).' },
              { label: 'Corner', paths: [], keys: ['corner'] },
              { label: 'Offset Bottom (px)', paths: ['bubble.offsetBottom'], status: 'dropped', note: 'Not carried over: the loader docks the launcher and the chat window in the page corner.' },
              { label: 'Offset Right (px)', paths: ['bubble.offsetRight'], status: 'dropped', note: 'Not carried over: the loader docks the launcher and the chat window in the page corner.' },
              { label: 'Card Offset Right (px)', paths: ['chatbar.cardOffsetRight'], status: 'dropped', note: 'Not carried over: the loader docks the trigger and the chat window in the page corner (Corner).' },
              { label: 'Card Offset Bottom (px)', paths: ['chatbar.cardOffsetBottom'], status: 'dropped', note: 'Not carried over: the loader docks the trigger and the chat window in the page corner (Corner).' },
              { label: 'Bar Offset Right (px)', paths: ['chatbar.barOffsetRight'], status: 'dropped', note: 'Not carried over: the loader docks the trigger and the chat window in the page corner (Corner).' },
              { label: 'Bar Offset Bottom (px)', paths: ['chatbar.barOffsetBottom'], status: 'dropped', note: 'Not carried over: the loader docks the trigger and the chat window in the page corner (Corner).' },
              { label: 'Offset Bottom (px)', paths: ['chatWindow.offsetBottom'], status: 'dropped', note: 'Not carried over: the loader docks the launcher and the chat window in the page corner.' },
              { label: 'Offset Right (px)', paths: ['chatWindow.offsetRight'], status: 'dropped', note: 'Not carried over: the loader docks the launcher and the chat window in the page corner.' },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'messages',
    label: 'Messages',
    accordions: [
      {
        id: 'messages',
        title: '',
        sections: [
          {
            title: 'Custom Messages',
            description: '',
            rows: [
              { label: 'Welcome message', paths: ['messages.welcome'], status: 'backend' },
              { label: 'Queueing message', paths: ['messages.queueing'], status: 'backend' },
              { label: 'Waiting message', paths: ['messages.waiting'], status: 'backend' },
              { label: 'Busy message', paths: ['messages.busy'], status: 'backend' },
              { label: 'Offline message', paths: ['messages.offline'], status: 'backend' },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'features',
    label: 'Features',
    accordions: [
      {
        id: 'features',
        title: '',
        sections: [
          {
            title: '',
            description: '',
            rows: [
              { label: 'Voice call', paths: ['features.voiceCallMaster'], keys: ['voiceCall'] },
              { label: 'Voice call button icon', paths: [], keys: ['iconPhone'] },
              { label: 'Enable voice call for Agents', paths: ['features.voiceCallAgents'], status: 'backend' },
              { label: 'Enable voice call for Visitors', paths: ['features.voiceCallVisitors'], status: 'backend' },
              { label: 'Video call', paths: ['features.videoCallMaster'], keys: ['videoCall'] },
              { label: 'Video call button icon', paths: [], keys: ['iconVideo'] },
              { label: 'Enable video call for Agents', paths: ['features.videoCallAgents'], status: 'backend' },
              { label: 'Enable video call for Visitors', paths: ['features.videoCallVisitors'], status: 'backend' },
              { label: 'Disable the visitor camera', paths: ['features.disableVisitorCamera'], status: 'backend' },
              { label: 'Enable close chat option for visitor end', paths: ['features.closeChatVisitor'], keys: ['endChat'] },
              { label: 'Average Queue Time (minutes)', paths: ['features.averageQueueTime'], status: 'backend' },
              { label: 'Chat Acceptance Time (minutes)', paths: ['features.chatAcceptanceTime'], status: 'backend' },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'forms',
    label: 'Forms',
    accordions: [
      {
        id: 'forms',
        title: '',
        sections: [
          {
            title: 'Live Chat Form',
            description: '',
            rows: [
              { label: 'Pre Chat Form', paths: ['forms.preChat.enabled', 'forms.preChat.selectedForm'], keys: ['prechat'], note: 'Choosing the form’s fields comes with the chat backend.' },
              { label: 'Post Chat Form', paths: ['forms.postChat.enabled', 'forms.postChat.selectedForm'], keys: ['postchat'], note: 'Choosing the form’s fields comes with the chat backend.' },
            ],
          },
          {
            title: 'Ticket Forms',
            description: '',
            rows: [
              { label: 'Form Heading', paths: ['forms.ticket.heading'], status: 'backend' },
              { label: 'Form Sub-Heading', paths: ['forms.ticket.subheading'], status: 'backend' },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'snippet',
    label: 'Code Snippet',
    accordions: [
      {
        id: 'snippet',
        title: '',
        sections: [
          {
            title: 'Website Widget Script',
            description: '',
            rows: [
              { label: 'Website Widget Script', paths: ['code-snippet-text'], snippet: true },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'quick-share',
    label: 'Quick Share',
    accordions: [
      {
        id: 'quick-share',
        title: '',
        sections: [
          {
            title: 'Share by Link',
            description: 'A link to a hosted page where visitors can start chatting.',
            rows: [
              { label: 'Share by Link', paths: [], status: 'dropped', note: 'Not carried over: the platform hosts no chat page of its own; the widget runs on the tenant’s sites.' },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'notifications',
    label: 'Notifications',
    accordions: [
      {
        id: 'notifications',
        title: '',
        sections: [
          {
            title: '',
            description: '',
            rows: [
              { label: 'Upload Icon', paths: ['notif-icon-file-input'], status: 'backend' },
              { label: 'Headline', paths: ['notification.headline'], status: 'backend' },
              { label: 'Description', paths: ['notification.description'], status: 'backend' },
              { label: 'Approve Button Text', paths: ['notification.approveText'], status: 'backend' },
              { label: 'Cancel Button Text', paths: ['notification.cancelText'], status: 'backend' },
              { label: 'Notification Permission', paths: ['notification.enabled'], status: 'backend' },
              { label: 'When to show', paths: ['notification.delayValue', 'notification.delayUnit'], status: 'backend' },
              { label: 'Prompt style', paths: ['radio-style-box1', 'radio-style-box2'], status: 'backend' },
              { label: 'Re-prompt Delay (days)', paths: ['notification.repromptDelay'], status: 'backend' },
            ],
          },
        ],
      },
    ],
  },
];
