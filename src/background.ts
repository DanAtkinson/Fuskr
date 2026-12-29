/// <reference types="chrome"/>

import { FuskrService } from './app/services/fuskr.service';
import { ChromeStorageData } from './app/models/chrome-storage/chrome-storage-data.model';

// Background script for Chrome extension
// This runs as a service worker in Manifest V3

export class BackgroundScript {
	private fuskrService = new FuskrService();
	private historyIds: [string, string][] = [];
	private recentId: string | null = null;
	private parentId: string | null = null;

	private options: ChromeStorageData = new ChromeStorageData();

	constructor() {
		this.initialize();
	}

	private initialize(): void {
		this.setupEventListeners();
		this.loadOptions();
		// Ensure context menus are created when service worker starts
		this.createContextMenus();
	}

	private setupEventListeners(): void {
		// Installation and update handling
		chrome.runtime.onInstalled.addListener((details) => {
			this.handleInstallation(details);
		});

		// Service worker startup - ensure context menus exist
		chrome.runtime.onStartup.addListener(() => {
			this.createContextMenus();
		});

		// Storage changes
		chrome.storage.onChanged.addListener((changes) => {
			this.handleStorageChanges(changes);
		});

		// Context menu clicks
		chrome.contextMenus.onClicked.addListener((info, tab) => {
			this.handleContextMenuClick(info, tab);
		});

		// Omnibox input
		chrome.omnibox.onInputEntered.addListener((text) => {
			this.handleOmniboxInput(text);
		});
	}

	private l18nify(name: string): string {
		return chrome.i18n.getMessage('Application_' + name);
	}

	private createRecentMenu(historyArray: string[]): void {
		if (this.recentId) {
			chrome.contextMenus.remove(this.recentId).catch(() => {
				// Menu may have already been removed by a concurrent removeAll call
			});
			this.recentId = null;
		}

		this.historyIds = [];

		if (!historyArray || historyArray.length === 0) {
			return;
		}

		this.recentId = this.createContextMenu({
			Id: 'FuskrRecent',
			ParentId: 'FuskrContextMenu',
			Title: this.l18nify('ContextMenu_Recent'),
		});

		for (let i = 0; i < historyArray.length; i++) {
			if (historyArray[i] !== '') {
				const historyId = this.createContextMenu({
					Id: `FuskrHistory_${i}`,
					ParentId: this.recentId,
					Title: historyArray[i],
				});
				this.historyIds.push([historyId, historyArray[i]]);
			}
		}

		if (historyArray.length > 0) {
			this.createContextMenu({
				Id: 'FuskrSeparator3',
				ParentId: this.recentId,
				ItemType: 'separator',
			});
			this.createContextMenu({
				Id: 'FuskrClearHistory',
				ParentId: this.recentId,
				Title: this.l18nify('ContextMenu_ClearRecentActivity'),
			});
		}
	}

	private createContextMenu(obj: { Context?: string[]; Id: string; ItemType?: 'normal' | 'checkbox' | 'radio' | 'separator'; ParentId?: string | null; TargetUrlPatterns?: string[]; Title?: string }): string {
		const contexts = obj.Context && obj.Context.length > 0 ? (obj.Context as [`${chrome.contextMenus.ContextType}`, ...`${chrome.contextMenus.ContextType}`[]]) : (['all'] as [`${chrome.contextMenus.ContextType}`]);
		return chrome.contextMenus.create({
			contexts,
			id: obj.Id,
			parentId: obj.ParentId || undefined,
			targetUrlPatterns: obj.TargetUrlPatterns || undefined,
			title: obj.Title as string,
			type: (obj.ItemType || 'normal') as 'normal',
		}) as string;
	}

	private createContextMenus(): void {
		// Target URLs for numeric patterns
		const targetUrls: string[] = [];
		for (let i = 0; i <= 9; i++) {
			targetUrls.push(`*://*/*${i}*`);
		}

		// Clear existing menus first
		chrome.contextMenus.removeAll(() => {
			// Reset cached IDs so createRecentMenu doesn't try to remove items
			// that were already cleared by this removeAll call
			this.recentId = null;
			this.historyIds = [];

			// Create new menus after clearing
			try {
				this.parentId = this.createContextMenu({
					Context: ['all'],
					Id: 'FuskrContextMenu',
					Title: this.l18nify('ContextMenu_Fusk'),
				});

				const incDecMenuId = this.createContextMenu({
					Context: ['image', 'video', 'audio', 'link'],
					Id: 'FuskrIncrementDecrement',
					ParentId: this.parentId,
					TargetUrlPatterns: targetUrls,
					Title: '+/-',
				});

				const incMenuId = this.createContextMenu({
					Context: ['image', 'video', 'audio', 'link'],
					Id: 'FuskrIncrement',
					ParentId: this.parentId,
					TargetUrlPatterns: targetUrls,
					Title: '+',
				});

				const decMenuId = this.createContextMenu({
					Context: ['image', 'video', 'audio', 'link'],
					Id: 'FuskrDecrement',
					ParentId: this.parentId,
					TargetUrlPatterns: targetUrls,
					Title: '-',
				});

				const numbers = [this.l18nify('ContextMenu_10'), this.l18nify('ContextMenu_20'), this.l18nify('ContextMenu_50'), this.l18nify('ContextMenu_100'), this.l18nify('ContextMenu_200'), this.l18nify('ContextMenu_500'), this.l18nify('ContextMenu_Other')];

				for (const number of numbers) {
					this.createContextMenu({
						Context: ['image', 'video', 'audio', 'link'],
						Id: `Fuskr_IncDec_${number}_Zero`,
						ParentId: incDecMenuId,
						Title: number,
					});
					this.createContextMenu({
						Context: ['image', 'video', 'audio', 'link'],
						Id: `Fuskr_IncDec_${number}_One`,
						ParentId: incMenuId,
						Title: number,
					});
					this.createContextMenu({
						Context: ['image', 'video', 'audio', 'link'],
						Id: `Fuskr_IncDec_${number}_NegOne`,
						ParentId: decMenuId,
						Title: number,
					});
				}

				this.createContextMenu({
					Context: ['image', 'video', 'audio', 'link'],
					Id: 'FuskrSeparator1',
					ItemType: 'separator',
					ParentId: this.parentId,
				});

				this.createContextMenu({
					Context: ['selection'],
					Id: 'FuskrCreateFromSelection',
					ParentId: this.parentId,
					Title: this.l18nify('ContextMenu_CreateFromSelection'),
				});

				this.createContextMenu({
					Id: 'FuskrManual',
					ParentId: this.parentId,
					Title: this.l18nify('ContextMenu_Manual'),
				});

				this.createContextMenu({
					Id: 'FuskrSeparator2',
					ItemType: 'separator',
					ParentId: this.parentId,
				});

				this.createContextMenu({
					Id: 'FuskrHistory',
					ParentId: this.parentId,
					Title: this.l18nify('ContextMenu_History'),
				});

				this.createContextMenu({
					Id: 'FuskrOptions',
					ParentId: this.parentId,
					Title: this.l18nify('ContextMenu_Options'),
				});

				this.createContextMenu({
					Id: 'FuskrHelp',
					ParentId: this.parentId,
					Title: this.l18nify('ContextMenu_Help'),
				});
			} catch (error) {
				console.error('Error creating context menus:', error);
			}
		});
	}

	private createEditorTab(
		tab: chrome.tabs.Tab,
		options: {
			customCountDirection?: -1 | 0 | 1;
			errorKey?: string;
			prefillUrl?: string;
		}
	): void {
		const queryParams = new URLSearchParams();

		if (options.prefillUrl) {
			queryParams.set('prefill', btoa(options.prefillUrl));
		}
		if (typeof options.customCountDirection === 'number') {
			queryParams.set('customCount', '1');
			queryParams.set('direction', options.customCountDirection.toString());
		}
		if (options.errorKey) {
			queryParams.set('errorKey', options.errorKey);
		}

		const queryString = queryParams.toString();
		const extensionPath = queryString.length > 0 ? `index.html#gallery?${queryString}` : 'index.html#gallery';
		this.openExtensionPage(tab, extensionPath);
	}

	private createTab(url: string, tab: chrome.tabs.Tab): void {
		if (!url || url.length === 0) {
			return;
		}

		this.addUrlToHistory(url, tab);
		// btoa() can produce '+' and '/' which are special in URL query strings.
		// encodeURIComponent ensures the base64 is safely embedded in the fragment.
		const encodedUrl = encodeURIComponent(btoa(url));
		this.openExtensionPage(tab, `index.html#gallery?url=${encodedUrl}`);
	}

	private openExtensionPage(tab: chrome.tabs.Tab, extensionPath: string): void {
		// Query current active tab to ensure we get the correct window context
		chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
			const activeTab = tabs[0] || tab;
			chrome.tabs.create({
				active: this.options.behaviour.openInForeground,
				index: (activeTab.index || 0) + 1,
				url: chrome.runtime.getURL(extensionPath),
				windowId: activeTab.windowId,
			});
		});
	}

	private addUrlToHistory(url: string, tab: chrome.tabs.Tab): void {
		if (tab.incognito || !this.options.behaviour.keepRecentFusks) {
			return;
		}

		const newHistory = [...this.options.behaviour.recentFusks, url].slice(-10);

		chrome.storage.sync.set({ behaviour: { ...this.options.behaviour, recentFusks: newHistory } });

		if (this.options.behaviour.keepRecentFusks) {
			this.createRecentMenu(newHistory);
		}
	}

	private handleInstallation(details: chrome.runtime.InstalledDetails): void {
		if (details.reason === 'install') {
			const defaultData = new ChromeStorageData();
			chrome.storage.sync.set(defaultData);
		} else if (details.reason === 'update') {
			// Note: localStorage is not available in service workers (Manifest V3)
			// Legacy migration is no longer needed for new installs
			// Existing users will need to reconfigure their settings
		}

		this.createContextMenus();
	}

	private handleStorageChanges(changes: Record<string, chrome.storage.StorageChange>): void {
		if (!changes) return;

		// Update the entire options object with new data
		if (changes['display']) {
			this.options.display = {
				...this.options.display,
				...(changes['display'].newValue as typeof this.options.display),
			};
		}
		if (changes['behaviour']) {
			this.options.behaviour = {
				...this.options.behaviour,
				...(changes['behaviour'].newValue as typeof this.options.behaviour),
			};
		}
		if (changes['safety']) {
			this.options.safety = {
				...this.options.safety,
				...(changes['safety'].newValue as typeof this.options.safety),
			};
		}
		if (changes['version']) {
			this.options.version = changes['version'].newValue as number;
		}

		// Handle recent menu updates
		if (changes['behaviour']) {
			const newBehaviour = changes['behaviour'].newValue as typeof this.options.behaviour;
			const oldBehaviour = changes['behaviour'].oldValue as typeof this.options.behaviour;
			if (newBehaviour?.keepRecentFusks !== oldBehaviour?.keepRecentFusks) {
				if (newBehaviour?.keepRecentFusks) {
					this.createRecentMenu(this.options.behaviour.recentFusks);
				} else {
					this.createRecentMenu([]);
				}
			}
		}
	}

	private loadOptions(): void {
		chrome.storage.sync.get(null, (items) => {
			if (items) {
				// Update with the new nested structure
				if (items['display']) {
					this.options.display = {
						...this.options.display,
						...(items['display'] as typeof this.options.display),
					};
				}
				if (items['behaviour']) {
					this.options.behaviour = {
						...this.options.behaviour,
						...(items['behaviour'] as typeof this.options.behaviour),
					};
				}
				if (items['safety']) {
					this.options.safety = {
						...this.options.safety,
						...(items['safety'] as typeof this.options.safety),
					};
				}
				if (items['version']) {
					this.options.version = items['version'] as number;
				}
			}

			if (this.options.behaviour.keepRecentFusks) {
				this.createRecentMenu(this.options.behaviour.recentFusks);
			}
		});
	}

	private handleContextMenuClick(info: chrome.contextMenus.OnClickData, tab?: chrome.tabs.Tab): void {
		if (!tab) return;

		switch (info.menuItemId) {
			case 'FuskrContextMenu':
			case 'FuskrDecrement':
			case 'FuskrIncrement':
			case 'FuskrIncrementDecrement':
			case 'FuskrRecent':
			case 'FuskrSeparator1':
			case 'FuskrSeparator2':
			case 'FuskrSeparator3':
				return;
			case 'FuskrCreateFromSelection':
				this.createFromSelectionOnClick(info, tab);
				return;
			case 'FuskrManual':
				this.manualOnClick(info, tab);
				return;
			case 'FuskrClearHistory':
				this.clearRecentOnClick();
				return;
			case 'FuskrHistory':
				this.historyOnClick(tab);
				return;
			case 'FuskrOptions':
				this.optionsOnClick(tab);
				return;
			case 'FuskrHelp':
				this.helpOnClick(tab);
				return;
		}

		if (typeof info.menuItemId === 'string') {
			if (info.menuItemId.includes('Fuskr_IncDec_')) {
				this.choiceOnClick(info, tab);
				return;
			}

			if (info.menuItemId.includes('FuskrHistory_')) {
				this.recentOnClick(info, tab);
				return;
			}
		}
	}

	private createFromSelectionOnClick(info: chrome.contextMenus.OnClickData, tab: chrome.tabs.Tab): void {
		const url = info.selectionText;
		if (!url) return;

		if (!this.fuskrService.isFuskable(url)) {
			this.createEditorTab(tab, {
				errorKey: 'Application_Prompt_NotAValidFusk',
				prefillUrl: url,
			});
			return;
		}

		this.createTab(url, tab);
	}

	private manualOnClick(info: chrome.contextMenus.OnClickData, tab: chrome.tabs.Tab): void {
		// For manual mode, use the URL from context (if available) or the current tab URL
		// This allows users to manually enter a URL or use the current page URL as a starting point
		let targetUrl = '';

		// Try to get URL from context first (if clicked on a link or image)
		if (info.linkUrl && this.isValidWebUrl(info.linkUrl)) {
			targetUrl = info.linkUrl;
		} else if (info.srcUrl && this.isValidWebUrl(info.srcUrl)) {
			targetUrl = info.srcUrl;
		} else if (tab.url && this.isValidWebUrl(tab.url)) {
			// Use the current tab URL if it's a valid web URL
			targetUrl = tab.url;
		}

		if (targetUrl && targetUrl.trim()) {
			// Prefill the URL bar without auto-generating, so the user can review and adjust
			this.createEditorTab(tab, { prefillUrl: targetUrl });
		} else {
			// If no valid URL available, open gallery in manual mode without pre-filling
			// Query current active tab to ensure we get the correct window context
			chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
				const activeTab = tabs[0] || tab;
				chrome.tabs.create({
					active: this.options.behaviour.openInForeground,
					index: (activeTab.index || 0) + 1,
					url: chrome.runtime.getURL('index.html'),
					windowId: activeTab.windowId,
				});
			});
		}
	}

	/**
	 * Check if a URL is a valid web URL (HTTP/HTTPS/FILE)
	 * Filters out browser-specific protocols like chrome://, edge://, firefox://, etc.
	 */
	private isValidWebUrl(url: string): boolean {
		if (!url || typeof url !== 'string') {
			return false;
		}

		// Allow HTTP, HTTPS, and FILE protocols
		return url.startsWith('http://') || url.startsWith('https://') || url.startsWith('file://');
	}

	private clearRecentOnClick(): void {
		this.createRecentMenu([]);
		this.options.behaviour = {
			...this.options.behaviour,
			recentFusks: [],
		};
		chrome.storage.sync.set({
			behaviour: this.options.behaviour,
		});
	}

	private helpOnClick(tab: chrome.tabs.Tab): void {
		// Query current active tab to ensure we get the correct window context
		chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
			const activeTab = tabs[0] || tab;
			chrome.tabs.create({
				url: chrome.runtime.getURL('index.html#/help'),
				windowId: activeTab.windowId,
			});
		});
	}

	private optionsOnClick(tab: chrome.tabs.Tab): void {
		// Query current active tab to ensure we get the correct window context
		chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
			const activeTab = tabs[0] || tab;
			chrome.tabs.create({
				url: chrome.runtime.getURL('index.html#/options'),
				windowId: activeTab.windowId,
			});
		});
	}

	private historyOnClick(tab: chrome.tabs.Tab): void {
		// Query current active tab to ensure we get the correct window context
		chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
			const activeTab = tabs[0] || tab;
			chrome.tabs.create({
				url: chrome.runtime.getURL('index.html#/history'),
				windowId: activeTab.windowId,
			});
		});
	}

	private choiceOnClick(info: chrome.contextMenus.OnClickData, tab: chrome.tabs.Tab): void {
		const url = info.linkUrl || info.srcUrl;
		if (!url) {
			this.createEditorTab(tab, { errorKey: 'Application_Prompt_NotAValidFusk' });
			return;
		}

		const menuItemRegexp = /^Fuskr_IncDec_(.+)_(NegOne|Zero|One)$/;
		const menuItemInfo = (info.menuItemId as string).match(menuItemRegexp);

		if (!menuItemInfo || menuItemInfo.length !== 3) {
			this.createEditorTab(tab, {
				errorKey: 'Application_Prompt_NotAValidFusk',
				prefillUrl: url,
			});
			return;
		}

		let direction: -1 | 0 | 1;
		switch (menuItemInfo[2]) {
			case 'One':
				direction = 1;
				break;
			case 'Zero':
				direction = 0;
				break;
			case 'NegOne':
				direction = -1;
				break;
			default:
				this.createEditorTab(tab, {
					errorKey: 'Application_Prompt_NotAValidFusk',
					prefillUrl: url,
				});
				return;
		}

		if (menuItemInfo[1] === this.l18nify('ContextMenu_Other')) {
			this.createEditorTab(tab, {
				customCountDirection: direction,
				prefillUrl: url,
			});
			return;
		}

		const numberMatch = menuItemInfo[1].match(/\d+/);
		if (!numberMatch) {
			this.createEditorTab(tab, {
				errorKey: 'Application_Prompt_NotAValidNumber',
				prefillUrl: url,
			});
			return;
		}

		const count = parseInt(numberMatch[0], 10);
		try {
			const fuskUrl = this.fuskrService.createFuskUrl(url, count, direction);
			this.createTab(fuskUrl, tab);
		} catch {
			this.createEditorTab(tab, {
				errorKey: 'Application_Prompt_NotAValidFusk',
				prefillUrl: url,
			});
		}
	}

	private recentOnClick(info: chrome.contextMenus.OnClickData, tab: chrome.tabs.Tab): void {
		const historyMatch = (info.menuItemId as string).match(/^FuskrHistory_(\d+)$/);
		if (!this.historyIds.length || !historyMatch || historyMatch.length !== 2) {
			console.warn('Invalid recent history menu selection');
			return;
		}

		const historyIndex = parseInt(historyMatch[1], 10);
		if (isNaN(historyIndex) || historyIndex < 0 || this.historyIds.length <= historyIndex) {
			console.warn('Recent history index out of range');
			return;
		}

		this.createTab(this.historyIds[historyIndex][1], tab);
	}

	private handleOmniboxInput(text: string): void {
		chrome.tabs.query({ currentWindow: true, active: true }, (tabs) => {
			if (tabs[0]) {
				this.createTab(text, tabs[0]);
			}
		});
	}
}

// Initialise the background script.
// The guard prevents errors when this module is imported in a test environment
// where the chrome global is not yet available.
if (typeof chrome !== 'undefined') {
	new BackgroundScript();
}
