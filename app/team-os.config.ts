/**
 * team-os.config.ts — the one place a team describes itself to the app.
 *
 * Name, logo, sidebar, folders, and the few rules the status pages follow.
 * Edit it by hand. Keep it pure data: no imports, no side effects, safe to
 * import from client components.
 *
 * Secrets (tokens, keys) never go here. They go in `.env.local` or your host's
 * environment settings (see `.env.example`).
 *
 * The values below describe Larkspur, a fictional company, so the app runs
 * against the sample content in `sample/` before your team has set anything
 * up. Every person and customer in it is invented. Replace them with yours
 * (the starter's "set up the app" prompt does it with you).
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type GitProviderKind = 'github' | 'gitlab';

export type NavSection = {
  /** Repo folder, e.g. "product". */
  folder: string;
  /** Label in the sidebar. */
  label: string;
};

export type PinnedPage = {
  href: string;
  label: string;
  /** Small caption under the label, e.g. "yesterday". */
  caption?: string;
};

export type WorkingWindow = {
  /** IANA timezones whose working hours together define the window. */
  timezones: string[];
  /** 0 = Sunday … 6 = Saturday. */
  days: number[];
  /** Local hours, inclusive start and exclusive end, applied in each timezone. */
  hours: { start: number; end: number };
  /** Local hour in each timezone at which the agent also reads Slack and asks the model. */
  modelPassHours: number[];
};

export type FocusPillar = {
  id: string;
  label: string;
};

export type CustomerType = {
  /** Stable id, used in the page address. */
  key: string;
  /** Label on the filter. */
  label: string;
  /** Regular expression (case-insensitive) matched against a row's "Applies to" cell. */
  match: string;
};

export type TeamOsConfig = {
  brand: {
    /** Site name in the header and page titles. */
    name: string;
    /** One line under the name on the home page. */
    tagline: string;
    /** The product this team builds. The digest and status prompts use it. */
    productName: string;
    /** The company. */
    companyName: string;
    /** Optional logo shown next to the name: a file in `public/`, e.g. "/logo.svg". */
    logo?: string;
    /** Public URL of the deployed site, no trailing slash. Falls back to NEXTAUTH_URL. */
    siteUrl?: string;
    /** Prefix for localStorage keys so two sites on one browser do not collide. */
    storagePrefix: string;
  };

  team: {
    /** The person who owns the site. Also who you are in local mode. */
    owner: { name: string; email: string };
    /** Email domain allowed to sign in. Env ALLOWED_EMAIL_DOMAIN overrides. */
    allowedDomain: string;
    /** Email domains that count as "us" when the status agent reads Slack. */
    internalDomains: string[];
  };

  bot: {
    /** Author of the commits the site makes on its own (digests, status). */
    name: string;
    email: string;
  };

  git: {
    /** Env GIT_PROVIDER overrides. */
    provider: GitProviderKind;
    /** Branch the site reads and writes. Env GIT_BRANCH overrides. */
    branch: string;
  };

  content: {
    /** Folder of daily digests. */
    dailyDir: string;
    /** Folder of project plans and their state files (the status pages). */
    commandCenterDir: string;
    /** The markdown data map the /data-model page reads. */
    dataModelDoc: string;
    /** The roster file the @-mention picker and Slack lookups read. */
    rosterFile: string;
    /** Top-level folders shown in the sidebar, in order, with labels. */
    navSections: NavSection[];
    /** Top-level folders that are not content: hidden from the sidebar, search, inbox and the digest. */
    excludedDirs: string[];
    /** Links under "Start here" on the home page. */
    pinnedPages: PinnedPage[];
    /** HTML comment marker that wraps the discussion block at the bottom of a doc. Changing it orphans existing comments. */
    commentMarker: string;
  };

  tracker: {
    /** Ticket key prefix, e.g. "ENG". Keys are matched as <prefix>-<digits>. */
    keyPrefix: string;
    /** Base URL of your Jira site, no trailing slash. Env JIRA_SITE overrides. */
    site: string;
    /** Project key the status pages scope to by default. */
    projectKey: string;
  };

  slack: {
    /** Workspace subdomain, for permalinks. Env SLACK_WORKSPACE_DOMAIN overrides. */
    workspaceDomain: string;
  };

  commandCenter: {
    window: WorkingWindow;
    /** Strategy focus areas that items in focus.md map to. */
    focusPillars: FocusPillar[];
    /**
     * One paragraph the status agent reads before judging Slack messages against plan items.
     * Say what kind of projects these are and what counts as progress.
     */
    agentPersona: string;
    /** Where a stuck item can be stuck. The agent picks one. */
    stuckWhere: string[];
    /** Line under the page title, before today's date. Defaults to brand.productName. */
    subtitle?: string;
  };

  dataModel: {
    /** The kinds of customer the data model distinguishes. Shown as a filter. */
    customerTypes: CustomerType[];
  };

  models: {
    /** Daily digest. Used only when ANTHROPIC_API_KEY is set. */
    light: string;
    /** Status judgments from Slack. Used only when ANTHROPIC_API_KEY is set. */
    standard: string;
  };

  /** Switch a page off and it leaves the sidebar. */
  modules: {
    commandCenter: boolean;
    dataModel: boolean;
  };
};

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const config: TeamOsConfig = {
  brand: {
    name: 'Larkspur OS',
    tagline: 'What the Larkspur team knows, decides and is working on',
    productName: 'Larkspur',
    companyName: 'Larkspur',
    // logo: '/logo.svg',
    storagePrefix: 'team-os',
  },

  team: {
    owner: { name: 'Dana Whitfield', email: 'dana@larkspur.example' },
    allowedDomain: 'larkspur.example',
    internalDomains: ['larkspur.example'],
  },

  bot: {
    name: 'Multiplayer OS',
    email: 'multiplayer-os@larkspur.example',
  },

  git: {
    provider: 'github',
    branch: 'main',
  },

  content: {
    dailyDir: 'daily',
    commandCenterDir: 'projects',
    dataModelDoc: 'product/customer-data-map.md',
    rosterFile: 'team.yaml',
    // These are the folders of the shared context starter. Add, remove or relabel to match your repo.
    navSections: [
      { folder: 'company', label: 'Company' },
      { folder: 'customers', label: 'Customers' },
      { folder: 'product', label: 'Product' },
      { folder: 'comms', label: 'Comms' },
      { folder: 'team', label: 'Team' },
      { folder: 'plans', label: 'Plans' },
      { folder: 'ideas', label: 'Ideas' },
      { folder: 'projects', label: 'Projects' },
    ],
    // 'app' is this app's own folder inside the team's repo.
    excludedDirs: ['app', 'node_modules', '_inbox'],
    pinnedPages: [
      { href: '/command-center', label: 'Project status', caption: 'plan and reality' },
      { href: '/doc/product/decisions/reminders-by-text.md', label: 'Reminders by text', caption: 'a decision, with its discussion' },
      { href: '/data-model', label: 'Customer data model', caption: 'a doc with its own view' },
      { href: '/visual/team/how-we-work.html', label: 'How we work', caption: 'visual page' },
    ],
    commentMarker: 'TEAM_OS_COMMENTS',
  },

  tracker: {
    keyPrefix: 'LKS',
    // Fictional. Replace with https://<your-workspace>.atlassian.net
    site: 'https://tracker.larkspur.example',
    projectKey: 'LKS',
  },

  slack: {
    workspaceDomain: 'larkspur',
  },

  commandCenter: {
    window: {
      // The first zone is the display timezone for dates on the page.
      timezones: ['America/New_York'],
      days: [1, 2, 3, 4, 5],
      hours: { start: 7, end: 20 },
      modelPassHours: [7, 17],
    },
    focusPillars: [
      { id: 'retention', label: 'Keep the customers we have' },
      { id: 'growth', label: 'Win the next ones' },
    ],
    agentPersona:
      'These are customer roll-outs and product projects for a B2B software product. ' +
      'Progress is a ticket moving, a session held, a document sent, or a customer replying. ' +
      'Prefer a precise "nothing changed" over a guess.',
    stuckWhere: ['us', 'customer', 'vendor', 'decision', 'capacity'],
  },

  dataModel: {
    customerTypes: [
      { key: 'single', label: 'Single clinics', match: 'single' },
      { key: 'groups', label: 'Clinic groups', match: 'group' },
    ],
  },

  models: {
    light: 'claude-haiku-5-5',
    standard: 'claude-sonnet-5-5',
  },

  modules: {
    commandCenter: true,
    dataModel: true,
  },
};

export default config;
