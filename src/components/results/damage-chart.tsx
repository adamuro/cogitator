"use client";

import { formatNumber } from "@/battle/outcome";
import { useTooltip } from "@/components/ui/tooltip";
import { Card } from "./card";
import { Legend } from "./legend";
import type { PartSummary } from "./parts";

interface DamageChartProps {
	title: string;
	parts: PartSummary[];
}

/** Compares the damage of the weapons, or of several units. */
export function DamageChart({ title, parts }: DamageChartProps) {
	const getTooltip = useTooltip();
	const longest = Math.max(
		...parts.map(({ damage, wasted }) => damage.mean + wasted.mean),
	);
	const hasWaste = parts.some(({ wasted }) => wasted.mean >= 0.05);

	return (
		<Card title={title}>
			<ul className="flex flex-1 flex-col justify-around gap-4">
				{parts.map(({ id, name, color, damage, wasted, slain }) => (
					<li key={id}>
						<div className="flex justify-between gap-4">
							{name}
							<span className="font-medium">{formatNumber(damage.mean)}</span>
						</div>
						<div className="mt-1 flex h-5 gap-0.5">
							<div
								{...getTooltip(
									[formatNumber(damage.mean), "wounds lost"],
									[formatNumber(slain.mean), "models slain"],
								)}
								className="h-full rounded-r-[4px] transition-[width] duration-300 hover:brightness-125"
								style={{
									width: `${(damage.mean / longest) * 100}%`,
									backgroundColor: color,
								}}
							/>
							<div
								{...getTooltip([formatNumber(wasted.mean), "damage wasted"])}
								className="h-full rounded-r-[4px] bg-accent transition-[width] duration-300 hover:brightness-125"
								style={{ width: `${(wasted.mean / longest) * 100}%` }}
							/>
						</div>
					</li>
				))}
			</ul>
			{hasWaste && (
				<Legend
					items={[
						{
							id: "wasted",
							name: "Wasted",
							color: "var(--accent)",
						},
					]}
				/>
			)}
		</Card>
	);
}
