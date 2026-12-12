<script>
	import AppHeader from '$lib/components/AppHeader.svelte';
	import * as m from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';

	let { data, form } = $props();

	let users = $derived(data.users ?? []);
	let adminCount = $derived(users.filter(user => user.role === 'admin').length);
	let viewerCount = $derived(users.filter(user => user.role === 'viewer').length);

	function currentLocale() {
		if (getLocale() === 'en') return 'en-GB';
		if (getLocale() === 'sq') return 'sq-AL';
		return 'de-DE';
	}

	function formatDate(value) {
		if (!value) return '–';

		const date = new Date(value);

		if (!Number.isFinite(date.getTime())) return '–';

		return date.toLocaleDateString(currentLocale(), {
			day: '2-digit',
			month: '2-digit',
			year: 'numeric'
		});
	}

	function getInitials(username) {
		if (!username) return 'U';

		const parts = username.trim().split(/\s+/);

		if (parts.length >= 2) {
			return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
		}

		return username.slice(0, 2).toUpperCase();
	}

	let statistics = $derived([
		{
			label: m.admin_registered_users(),
			value: users.length,
			icon: 'users'
		},
		{
			label: m.admin_administrator(),
			value: adminCount,
			icon: 'shield'
		},
		{
			label: m.admin_viewer(),
			value: viewerCount,
			icon: 'eye'
		}
	]);
</script>

{#snippet icon(name, size = 'h-5 w-5')}
	<svg
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="1.6"
		stroke-linecap="round"
		stroke-linejoin="round"
		class={size}
		aria-hidden="true"
	>
		{#if name === 'users'}
			<circle cx="9" cy="7" r="3" />
			<path d="M3 20v-3a6 6 0 0 1 12 0v3" />
			<path d="M16 4a3 3 0 0 1 0 6M17 12a5 5 0 0 1 4 5v3" />

		{:else if name === 'shield'}
			<path d="M12 3 3 7v5c0 5 5 8 9 10 4-2 9-5 9-10V7Z" />
			<path d="m8 12 3 3 5-6" />

		{:else if name === 'eye'}
			<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
			<circle cx="12" cy="12" r="3" />

		{:else if name === 'chevron'}
			<path d="m6 9 6 6 6-6" />

		{:else if name === 'check'}
			<path d="m5 12 4 4 10-10" />

		{:else if name === 'warning'}
			<path d="m12 3 10 18H2L12 3Z" />
			<path d="M12 9v5M12 17h.01" />

		{:else if name === 'lock'}
			<rect x="5" y="10" width="14" height="11" rx="2" />
			<path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />

		{:else if name === 'calendar'}
			<rect x="3" y="5" width="18" height="16" rx="2" />
			<path d="M8 3v4M16 3v4M3 10h18" />

		{:else if name === 'save'}
			<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12l4 4v12a2 2 0 0 1-2 2Z" />
			<path d="M7 3v6h10V3M7 21v-8h10v8" />
		{/if}
	</svg>
{/snippet}

<svelte:head>
	<title>{m.admin_breadcrumb()} · BioBox</title>
</svelte:head>

<div class="min-h-screen bg-background px-6 py-6 font-sans text-primary-text sm:px-9">

	<AppHeader active="benutzer" />

	<main class="mx-auto max-w-[1600px] pb-10 pt-5">

		<!-- SEITENTITEL -->

		<div class="mb-5 flex items-center gap-3">

			<div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-accent-light text-primary">
				{@render icon('users', 'h-6 w-6')}
			</div>

			<div>
				<h1 class="text-[23px] font-semibold leading-tight tracking-tight">
					{m.admin_title()}
				</h1>

				<p class="mt-1 text-[12px] text-secondary-text">
					{m.admin_intro()}
				</p>
			</div>

		</div>

		<!-- ÜBERSICHT -->

		<section class="grid grid-cols-1 gap-3 sm:grid-cols-3">

			{#each statistics as statistic}

				<div class="flex items-center gap-4 rounded-lg border border-border bg-surface p-5">

					<div class="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-accent-light text-primary">
						{@render icon(statistic.icon, 'h-7 w-7')}
					</div>

					<div class="min-w-0 flex-1">

						<p class="text-[12px] font-medium text-secondary-text">
							{statistic.label}
						</p>

						<p class="mt-1 text-[28px] font-semibold leading-tight tracking-tight tabular-nums">
							{statistic.value}
						</p>

					</div>

				</div>

			{/each}

		</section>

		<!-- RÜCKMELDUNGEN -->

		{#if form?.success}

			<div
				role="status"
				class="mt-4 flex items-center gap-3 rounded-lg border border-border bg-accent-light px-4 py-3 text-[13px] font-medium text-primary"
			>
				{@render icon('check', 'h-5 w-5 shrink-0')}

				{m.admin_role_changed()}
			</div>

		{/if}

		{#if form?.error}

			<div
				role="alert"
				class="mt-4 flex items-center gap-3 rounded-lg border border-danger/30 bg-danger-light px-4 py-3 text-[13px] text-danger"
			>
				{@render icon('warning', 'h-5 w-5 shrink-0')}

				{form.error}
			</div>

		{/if}

		<!-- BENUTZERVERWALTUNG -->

		<section class="mt-5 min-w-0 overflow-hidden rounded-lg border border-border bg-surface">

			<div class="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">

				<div class="flex items-center gap-3">

					<span class="text-primary">
						{@render icon('users', 'h-7 w-7')}
					</span>

					<h2 class="text-lg font-semibold">
						{m.admin_registered_users()}
					</h2>

				</div>

				<span class="rounded-md bg-surface-muted px-3 py-1.5 text-xs font-semibold tabular-nums text-secondary-text">
					{users.length}
				</span>

			</div>

			<div class="overflow-x-auto">

				<table class="w-full min-w-[850px] text-left text-[13px]">

					<thead class="border-b border-border bg-surface-muted/50">

						<tr>

							<th class="px-5 py-3.5 text-[12px] font-semibold text-secondary-text">
								{m.admin_user()}
							</th>

							<th class="px-5 py-3.5 text-[12px] font-semibold text-secondary-text">
								{m.admin_email()}
							</th>

							<th class="px-5 py-3.5 text-[12px] font-semibold text-secondary-text">
								{m.admin_registered()}
							</th>

							<th class="px-5 py-3.5 text-[12px] font-semibold text-secondary-text">
								{m.admin_role()}
							</th>

							<th class="px-5 py-3.5 text-[12px] font-semibold text-secondary-text">
								{m.admin_action()}
							</th>

						</tr>

					</thead>

					<tbody class="divide-y divide-border">

						{#each users as user (user.id)}

							<tr class="transition-colors hover:bg-surface-muted/40">

								<!-- BENUTZER -->

								<td class="px-5 py-4">

									<div class="flex items-center gap-3">

										<div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-light text-[13px] font-semibold text-primary">

											{getInitials(user.username)}

										</div>

										<div>

											<p class="font-semibold">
												{user.username}
											</p>

											{#if user.id === data.user?.id}

												<p class="mt-1 text-[10px] font-medium text-primary">
													{m.admin_your_account()}
												</p>

											{/if}

										</div>

									</div>

								</td>

								<!-- E-MAIL -->

								<td class="px-5 py-4 text-secondary-text">
									{user.email}
								</td>

								<!-- REGISTRIERUNGSDATUM -->

								<td class="px-5 py-4">

									<div class="flex items-center gap-2 whitespace-nowrap text-secondary-text">

										{@render icon('calendar', 'h-4 w-4 shrink-0')}

										<span class="tabular-nums">
											{formatDate(user.created_at)}
										</span>

									</div>

								</td>

								<!-- ROLLE -->

								<td class="px-5 py-4">

									<span class={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1.5 text-[11px] font-medium ${
										user.role === 'admin'
											? 'border-primary/20 bg-accent-light text-primary'
											: 'border-border bg-surface-muted text-secondary-text'
									}`}>

										{@render icon(
											user.role === 'admin' ? 'shield' : 'eye',
											'h-4 w-4'
										)}

										{user.role === 'admin'
											? m.admin_administrator()
											: m.admin_viewer()}

									</span>

								</td>

								<!-- ROLLE BEARBEITEN -->

								<td class="px-5 py-4">

									{#if user.id === data.user?.id}

										<div class="flex items-center gap-2 text-[12px] text-secondary-text">

											{@render icon('lock', 'h-4 w-4')}

											{m.admin_own_account()}

										</div>

									{:else}

										<form
											method="POST"
											action="?/changeRole"
											class="flex items-center gap-2"
										>

											<input
												type="hidden"
												name="userId"
												value={user.id}
											/>

											<div class="relative">

												<select
													name="role"
													value={user.role}
													aria-label={m.admin_role()}
													class="h-9 w-[180px] appearance-none rounded-md border border-border bg-surface pl-3 pr-9 text-[12px] font-medium outline-none transition-colors hover:border-primary/50 focus:border-primary"
												>

													<option value="viewer">
														{m.admin_viewer()}
													</option>

													<option value="admin">
														{m.admin_administrator()}
													</option>

												</select>

												<span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-secondary-text">

													{@render icon('chevron', 'h-4 w-4')}

												</span>

											</div>

											<button
												type="submit"
												class="flex h-9 shrink-0 items-center justify-center gap-2 rounded-md bg-primary px-3.5 text-[12px] font-medium text-white transition-colors hover:bg-primary-hover"
											>

												{@render icon('save', 'h-4 w-4')}

												{m.admin_save()}

											</button>

										</form>

									{/if}

								</td>

							</tr>

						{/each}

					</tbody>

				</table>

			</div>

		</section>

	</main>

</div>