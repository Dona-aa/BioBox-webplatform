<script>
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { invalidateAll } from '$app/navigation';
	import * as m from '$lib/paraglide/messages.js';
	import LanguageSwitcher from '$lib/components/LanguageSwitcher.svelte';

	let { active } = $props();

	let profileOpen = $state(false);
	let profileMenu = $state();

	let user = $derived(page.data.user);
	let notificationCount = $derived(page.data.notificationCount ?? 0);

	function navClass(pageName) {
		const base =
			'whitespace-nowrap rounded-md px-3 py-2 text-[13px] font-medium transition-colors';

		if (active === pageName) {
			return `${base} bg-navigation-active text-white`;
		}

		return `${base} text-navigation-text hover:bg-white/10 hover:text-white`;
	}

	function getInitials(username) {
		if (!username || !username.trim()) {
			return 'U';
		}

		const parts = username.trim().split(/\s+/);

		if (parts.length >= 2) {
			return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
		}

		return username.slice(0, 2).toUpperCase();
	}

	onMount(() => {
		function handleClickOutside(event) {
			if (
				profileOpen &&
				profileMenu &&
				!profileMenu.contains(event.target)
			) {
				profileOpen = false;
			}
		}

		document.addEventListener('click', handleClickOutside);

		const interval = setInterval(() => {
			invalidateAll();
		}, 15000);

		return () => {
			document.removeEventListener('click', handleClickOutside);
			clearInterval(interval);
		};
	});
</script>

<header
	class="relative z-40 -mx-6 -mt-6 border-b border-white/10 bg-navigation px-6 font-sans sm:-mx-9 sm:px-9"
>
	<div
		class="mx-auto flex min-h-[60px] max-w-[1600px] flex-wrap items-center justify-between gap-x-5 gap-y-2 py-2 xl:flex-nowrap"
	>
		<!-- LOGO -->
		<a href="/" class="flex shrink-0 items-center gap-2.5">
			<svg
				viewBox="0 0 24 24"
				class="h-8 w-8 text-[#C4D2BC]"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path d="M21 8.5 12 3 3 8.5v7L12 21l9-5.5v-7Z" />
				<path d="M3 8.5 12 14l9-5.5M12 14v7" />
			</svg>

			<span
				class="font-heading text-[23px] font-semibold tracking-[-0.045em] text-white"
			>
				BioBox
			</span>
		</a>

		<div class="hidden h-6 w-px shrink-0 bg-white/20 xl:block"></div>

		<!-- NAVIGATION -->
		<nav
			class="order-3 flex w-full min-w-0 items-center gap-1 overflow-x-auto border-t border-white/10 pt-2 xl:order-2 xl:flex-1 xl:justify-center xl:border-0 xl:pt-0"
			aria-label={m.header_navigation()}
		>
			<a
				href="/dashboard"
				class={navClass('dashboard')}
				aria-current={active === 'dashboard' ? 'page' : undefined}
			>
				{m.header_dashboard()}
			</a>

			<a
				href="/live-daten"
				class={navClass('live-daten')}
				aria-current={active === 'live-daten' ? 'page' : undefined}
			>
				{m.header_live_data()}
			</a>

			<a
				href="/verlauf"
				class={navClass('verlauf')}
				aria-current={active === 'verlauf' ? 'page' : undefined}
			>
				{m.header_history()}
			</a>

			{#if user?.role === 'admin'}
				<a
					href="/steuerung"
					class={navClass('steuerung')}
					aria-current={active === 'steuerung' ? 'page' : undefined}
				>
					{m.header_control()}
				</a>
			{/if}

			<a
				href="/pflanzenanalyse"
				class={navClass('pflanzenanalyse')}
				aria-current={active === 'pflanzenanalyse' ? 'page' : undefined}
			>
				{m.header_plant_analysis()}
			</a>

			<a
				href="/warnungen"
				class={navClass('warnungen')}
				aria-current={active === 'warnungen' ? 'page' : undefined}
			>
				{m.header_alerts()}
			</a>
		</nav>

		<!-- RECHTER BEREICH -->
		<div class="order-2 flex shrink-0 items-center gap-3 xl:order-3">
			<div class="hidden h-6 w-px bg-white/20 xl:block"></div>

			<!-- SPRACHAUSWAHL -->
			<LanguageSwitcher />

			<div class="h-5 w-px bg-white/20"></div>

			<!-- BENACHRICHTIGUNGEN -->
			<a
				href="/warnungen"
				aria-label={`${m.header_alerts()} (${notificationCount})`}
				title={`${m.header_alerts()} (${notificationCount})`}
				class="relative flex h-8 w-8 items-center justify-center rounded-md text-navigation-text transition-colors hover:bg-white/10 hover:text-white"
			>
				<svg
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="1.6"
					stroke-linecap="round"
					stroke-linejoin="round"
					class="h-5 w-5"
					aria-hidden="true"
				>
					<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
					<path d="M10 21h4" />
				</svg>

				{#if notificationCount > 0}
					<span
						class="absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full border-2 border-navigation bg-[#E36A56]"
					></span>
				{/if}
			</a>

			<!-- PROFIL -->
			<div class="relative shrink-0" bind:this={profileMenu}>
				<button
					type="button"
					onclick={() => profileOpen = !profileOpen}
					aria-label={m.header_profile()}
					aria-expanded={profileOpen}
					class="flex h-9 w-9 items-center justify-center rounded-full bg-[#DCE3D3] text-xs font-semibold text-navigation transition-colors hover:bg-white"
				>
					{getInitials(user?.username)}
				</button>

				{#if profileOpen}
					<div
						class="absolute right-0 z-50 mt-3 w-64 rounded-lg border border-border bg-surface p-2 shadow-lg"
					>
						<div class="px-3 py-3">
							<p class="font-semibold text-primary-text">
								{user?.username}
							</p>

							<p class="mt-1 break-all text-sm text-secondary-text">
								{user?.email}
							</p>

							<p
								class="mt-2 text-xs font-medium uppercase tracking-[0.08em] text-secondary-text"
							>
								{user?.role === 'admin'
									? m.header_admin()
									: m.header_viewer()}
							</p>
						</div>

						<div class="border-t border-border pt-2">
							{#if user?.role === 'admin'}
								<a
									href="/benutzer"
									onclick={() => profileOpen = false}
									class="block w-full rounded-md px-3 py-2.5 text-left text-sm font-medium text-primary-text transition-colors hover:bg-surface-muted"
								>
									{m.header_user_management()}
								</a>
							{/if}

							<form method="POST" action="/logout">
								<input
									type="hidden"
									name="redirectTo"
									value="login"
								/>

								<button
									type="submit"
									class="w-full rounded-md px-3 py-2.5 text-left text-sm font-medium text-primary-text transition-colors hover:bg-surface-muted"
								>
									{m.header_switch_account()}
								</button>
							</form>

							<form method="POST" action="/logout">
								<input
									type="hidden"
									name="redirectTo"
									value="home"
								/>

								<button
									type="submit"
									class="w-full rounded-md px-3 py-2.5 text-left text-sm font-medium text-danger transition-colors hover:bg-danger-light"
								>
									{m.header_logout()}
								</button>
							</form>
						</div>
					</div>
				{/if}
			</div>
		</div>
	</div>
</header>