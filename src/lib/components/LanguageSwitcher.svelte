<script>
	import { onMount } from 'svelte';
	import * as m from '$lib/paraglide/messages.js';
	import { getLocale, setLocale } from '$lib/paraglide/runtime.js';

	let open = $state(false);
	let menu = $state();
	let trigger = $state();
	let selectedLocale = $state(getLocale());

	const languages = [
		{ code: 'de', initials: 'DE', name: 'Deutsch' },
		{ code: 'en', initials: 'EN', name: 'English' },
		{ code: 'sq', initials: 'SQ', name: 'Shqip' }
	];

	function changeLanguage(code) {
		open = false;

		if (code !== selectedLocale) {
			selectedLocale = code;
			setLocale(code);
		}

		trigger?.focus();
	}

	onMount(() => {
		function handleClickOutside(event) {
			if (menu && !menu.contains(event.target)) {
				open = false;
			}
		}

		function handleKeydown(event) {
			if (event.key === 'Escape' && open) {
				open = false;
				trigger?.focus();
			}
		}

		document.addEventListener('click', handleClickOutside);
		document.addEventListener('keydown', handleKeydown);

		return () => {
			document.removeEventListener('click', handleClickOutside);
			document.removeEventListener('keydown', handleKeydown);
		};
	});
</script>

{#snippet flag(code)}
	<div class="h-[15px] w-[23px] shrink-0 overflow-hidden rounded-[2px] ring-1 ring-black/10">

		{#if code === 'de'}

			<svg viewBox="0 0 30 20" class="h-full w-full" aria-hidden="true">
				<rect width="30" height="20" fill="#FFCE00" />
				<rect width="30" height="13.33" fill="#DD0000" />
				<rect width="30" height="6.67" fill="#000000" />
			</svg>

		{:else if code === 'en'}

			<svg viewBox="0 0 60 40" class="h-full w-full" aria-hidden="true">
				<rect width="60" height="40" fill="#012169" />

				<path
					d="M0 0 60 40M60 0 0 40"
					stroke="white"
					stroke-width="9"
				/>

				<path
					d="M0 0 60 40M60 0 0 40"
					stroke="#C8102E"
					stroke-width="3.5"
				/>

				<path
					d="M30 0V40M0 20H60"
					stroke="white"
					stroke-width="13"
				/>

				<path
					d="M30 0V40M0 20H60"
					stroke="#C8102E"
					stroke-width="7.5"
				/>
			</svg>

		{:else if code === 'sq'}

			<svg viewBox="0 0 30 20" class="h-full w-full" aria-hidden="true">
				<rect width="30" height="20" fill="#E41E20" />

				<g fill="#000000">
					<path d="
						M15 7
						L13 5 11 3 8 3
						L10 4 9 5 12 5 13 8
						L10 7 7 5 5 4
						L6 7 9 9 5 7
						L5 9 9 11 5 10
						L6 12 10 13 7 13
						L9 15 12 14
						L11 16 8 17 12 17
						L14 14 15 18
						L16 14 18 17 22 17
						L19 16 18 14
						L21 15 23 13 20 13
						L24 12 25 10 21 11
						L25 9 25 7 21 9
						L24 7 25 4 23 5
						L20 7 17 8 18 5
						L21 5 20 4 22 3
						L19 3 17 5Z
					" />
				</g>
			</svg>

		{/if}

	</div>
{/snippet}

<div class="relative shrink-0" bind:this={menu}>

	<!-- SPRACHAUSWAHL -->

	<button
		bind:this={trigger}
		type="button"
		onclick={() => open = !open}
		aria-label={m.language()}
		aria-expanded={open}
		aria-controls="language-options"
		class={`flex h-9 items-center gap-2 rounded-md px-2.5
			text-navigation-text transition-colors
			hover:bg-white/10 hover:text-white
			${open ? 'bg-white/10 text-white' : ''}`}
	>

		{@render flag(selectedLocale)}

		<span class="text-xs font-semibold uppercase tracking-wide">
			{selectedLocale}
		</span>

		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="1.7"
			stroke-linecap="round"
			stroke-linejoin="round"
			class={`h-3.5 w-3.5 transition-transform
				${open ? 'rotate-180' : ''}`}
			aria-hidden="true"
		>
			<path d="m6 9 6 6 6-6" />
		</svg>

	</button>

	<!-- SPRACHMENÜ -->

	{#if open}

		<div
			id="language-options"
			class="absolute right-0 top-full z-50 mt-3 w-[220px]
				rounded-lg border border-border bg-surface p-1.5 shadow-lg"
		>

			<p class="px-3 pb-2 pt-2 text-[10px] font-semibold uppercase
				tracking-wider text-secondary-text">
				{m.language()}
			</p>

			{#each languages as language}

				<button
					type="button"
					lang={language.code}
					onclick={() => changeLanguage(language.code)}
					aria-pressed={selectedLocale === language.code}
					class={`flex w-full items-center gap-3 rounded-md
						px-3 py-3 text-left transition-colors
						${selectedLocale === language.code
							? 'bg-accent-light text-primary'
							: 'text-primary-text hover:bg-surface-muted'}`}
				>

					{@render flag(language.code)}

					<span class="w-6 shrink-0 text-[11px] font-semibold uppercase">
						{language.initials}
					</span>

					<span class="min-w-0 flex-1 text-[13px] font-medium">
						{language.name}
					</span>

					<div class="flex h-4 w-4 shrink-0 items-center justify-center">

						{#if selectedLocale === language.code}

							<svg
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								stroke-linejoin="round"
								class="h-4 w-4"
								aria-hidden="true"
							>
								<path d="m5 12 4 4L19 6" />
							</svg>

						{/if}

					</div>

				</button>

			{/each}

		</div>

	{/if}

</div>