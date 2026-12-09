<script>
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import * as m from '$lib/paraglide/messages.js';
	import LanguageSwitcher from '$lib/components/LanguageSwitcher.svelte';

	let { active } = $props();

	let profileOpen = $state(false);
	let profileMenu;

	let user = $derived(page.data.user);

	function navClass(pageName) {
		if (active === pageName) {
			return 'rounded-md bg-navigation-active px-4 py-2.5 text-sm font-medium text-white';
		}

		return 'rounded-md px-4 py-2.5 text-sm font-medium text-navigation-text transition-colors hover:bg-white/10 hover:text-white';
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

		return () => {
			document.removeEventListener('click', handleClickOutside);
		};
	});
</script>

<header class="relative z-40 -mx-6 -mt-6 border-b border-white/10 bg-navigation px-6 font-sans sm:-mx-9 sm:px-9">

	<div class="mx-auto flex min-h-[72px] max-w-[1600px] flex-wrap items-center justify-between gap-4 py-4 xl:flex-nowrap xl:py-0">

		<!-- LOGO -->
		<a href="/" class="flex shrink-0 items-center gap-3">

			<svg
				viewBox="0 0 24 24"
				class="h-9 w-9 text-[#C4D2BC]"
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

			<span class="font-heading text-[25px] font-semibold tracking-[-0.045em] text-white">
				BioBox
			</span>

		</a>

		<!-- TRENNLINIE -->
		<div class="hidden h-7 w-px shrink-0 bg-white/20 xl:block"></div>

		<!-- NAVIGATION -->
		<nav
			class="order-3 flex w-full items-center gap-1 overflow-x-auto whitespace-nowrap border-t border-white/10 pt-3 xl:order-2 xl:w-auto xl:gap-1 xl:overflow-visible xl:border-0 xl:pt-0"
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

			<a
				href="/steuerung"
				class={navClass('steuerung')}
				aria-current={active === 'steuerung' ? 'page' : undefined}
			>
				{m.header_control()}
			</a>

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
		<div class="order-2 flex shrink-0 items-center gap-4 xl:order-3">

			<div class="hidden h-7 w-px bg-white/20 xl:block"></div>

			<!-- LANGUAGE SWITCHER -->
			<LanguageSwitcher />

			<div class="h-6 w-px bg-white/20"></div>

			<!-- BENACHRICHTIGUNGEN -->
			<a
				href="/warnungen"
				aria-label={m.header_alerts()}
				title={m.header_alerts()}
				class="relative flex h-9 w-9 items-center justify-center rounded-md text-navigation-text transition-colors hover:bg-white/10 hover:text-white"
			>
				<svg
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="1.6"
					stroke-linecap="round"
					stroke-linejoin="round"
					class="h-[22px] w-[22px]"
					aria-hidden="true"
				>
					<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
					<path d="M10 21h4" />
				</svg>
			</a>

			<!-- PROFIL -->
			<div class="relative shrink-0" bind:this={profileMenu}>

				<button
					type="button"
					onclick={() => profileOpen = !profileOpen}
					aria-label={m.header_profile()}
					aria-expanded={profileOpen}
					class="flex h-10 w-10 items-center justify-center rounded-full bg-[#DCE3D3] text-sm font-semibold text-navigation transition-colors hover:bg-white"
				>
					{getInitials(user?.username)}
				</button>

				{#if profileOpen}

					<div class="absolute right-0 z-50 mt-3 w-64 rounded-lg border border-border bg-surface p-2 shadow-lg">

						<div class="px-4 py-4">

							<p class="font-semibold text-primary-text">
								{user?.username}
							</p>

							<p class="mt-1 break-all text-sm text-secondary-text">
								{user?.email}
							</p>

							<p class="mt-2 text-xs font-medium uppercase tracking-[0.08em] text-secondary-text">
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
									class="block w-full rounded-md px-4 py-3 text-left text-sm font-medium text-primary-text transition-colors hover:bg-surface-muted"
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
									class="w-full rounded-md px-4 py-3 text-left text-sm font-medium text-primary-text transition-colors hover:bg-surface-muted"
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
									class="w-full rounded-md px-4 py-3 text-left text-sm font-medium text-danger transition-colors hover:bg-danger-light"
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