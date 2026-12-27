import { formatRoll } from "@/lib/parse";
import type { Target } from "@/targets/types";

/** The characteristics that say how hard a target is to destroy, for each kind of its models. */
export function TargetProfile({
	points,
	models,
}: Pick<Target, "points" | "models">) {
	const hasInvulnerable = models.some(({ invulnerable }) => invulnerable);
	const hasFeelNoPain = models.some(({ feelNoPain }) => feelNoPain);
	const columns = [
		{ label: "T", title: "Toughness" },
		{ label: "SV", title: "Save" },
		...(hasInvulnerable ? [{ label: "INV", title: "Invulnerable save" }] : []),
		...(hasFeelNoPain ? [{ label: "FNP", title: "Feel No Pain" }] : []),
		{ label: "W", title: "Wounds" },
	];
	return (
		<table className="w-full">
			<thead>
				<tr className="text-xs text-muted-foreground">
					<td className="pr-3 text-sm">{points} pts</td>
					{columns.map(({ label, title }) => (
						<th
							key={label}
							scope="col"
							className="px-2 font-medium max-[22.5rem]:px-1 sm:px-2.5"
						>
							<abbr title={title} className="no-underline">
								{label}
							</abbr>
						</th>
					))}
				</tr>
			</thead>
			<tbody>
				{models.map((model) => (
					<tr key={model.name}>
						<th
							scope="row"
							className="py-1 pr-3 text-left text-sm leading-tight font-medium"
						>
							{model.count > 1 && `${model.count}×\u00a0`}
							{model.name}
						</th>
						{[
							model.toughness,
							formatRoll(model.save),
							...(hasInvulnerable ? [formatRoll(model.invulnerable)] : []),
							...(hasFeelNoPain ? [formatRoll(model.feelNoPain)] : []),
							model.wounds,
						].map((value, column) => (
							<td
								key={columns[column]?.label}
								className="px-2 py-1 text-center text-xl font-semibold max-[22.5rem]:px-1 sm:px-2.5"
							>
								{value}
							</td>
						))}
					</tr>
				))}
			</tbody>
		</table>
	);
}
