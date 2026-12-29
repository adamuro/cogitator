"use client";

import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	createContext,
	type ReactNode,
	useContext,
	useDeferredValue,
	useMemo,
} from "react";
import type {
	Catalogue,
	Detachment,
	DetailsCatalogue,
	Stratagem,
	Unit,
} from "@/catalogue/types";
import { loadUnits } from "@/lib/units";

/** The units with everything that belongs to them, which are only loaded once. */
export const catalogue = queryOptions({
	queryKey: ["catalogue"],
	queryFn: loadUnits,
	staleTime: Number.POSITIVE_INFINITY,
	retry: 1,
});

interface CatalogueState {
	/** Undefined until the units have loaded. */
	data: Catalogue | undefined;
	/** Whether the units are on their way. They aren't if there's no connection, or if they couldn't be loaded. */
	isLoading: boolean;
	/** Whether the units couldn't be loaded. */
	isError: boolean;
	/** Tries to load them once more after that. */
	retry: () => void;
	datasheets: ReadonlyMap<string, Unit>;
	stratagems: ReadonlyMap<string, Stratagem>;
	detachments: ReadonlyMap<string, Detachment>;
}

const CatalogueContext = createContext<CatalogueState | null>(null);

/** Loads the units for everything that's inside it. */
export function CatalogueProvider({ children }: { children: ReactNode }) {
	const query = useQuery(catalogue);
	const { isError, refetch } = query;
	// Much of the page changes once they're there. Deferred, React does that in small steps, so that phones still answer
	// to touches.
	const data = useDeferredValue(query.data);
	const isLoading = useDeferredValue(query.isLoading);
	const byId = useMemo(
		() => ({
			datasheets: toMap(data?.units),
			stratagems: toMap(data?.stratagems),
			detachments: toMap(data?.detachments),
		}),
		[data],
	);
	const value = useMemo(
		() => ({
			data,
			isLoading,
			isError,
			retry: () => void refetch(),
			...byId,
		}),
		[data, isLoading, isError, refetch, byId],
	);
	return (
		<CatalogueContext.Provider value={value}>
			{children}
		</CatalogueContext.Provider>
	);
}

function toMap<T extends { id: string }>(items: T[] = []) {
	return new Map(items.map((item) => [item.id, item]));
}

export function useCatalogue(): CatalogueState {
	const state = useContext(CatalogueContext);
	if (!state) throw new Error("The units need a CatalogueProvider.");
	return state;
}

const details = queryOptions({
	queryKey: ["details"],
	queryFn: async (): Promise<DetailsCatalogue> => {
		const response = await fetch("/details.json");
		if (!response.ok) throw new Error("The details of the units are missing.");

		return response.json();
	},
	staleTime: Number.POSITIVE_INFINITY,
	retry: 1,
	// Without a connection, the service worker still has the file. If it doesn't, whatever needs it goes on without it,
	// rather than waiting, and gets it once there's a connection again.
	networkMode: "always",
	refetchOnReconnect: true,
});

/**
 * Loads the names of every ability of the units, which only their full profiles show, once one of them opens, or a list
 * that names their wargear.
 */
export function useDetails(isEnabled = true) {
	return useQuery({ ...details, enabled: isEnabled });
}

/** Loads the same for something that only needs it once. Returns undefined if that fails. */
export function useLoadDetails(): () => Promise<DetailsCatalogue | undefined> {
	const client = useQueryClient();
	return () => client.fetchQuery(details).catch(() => undefined);
}

/** Starts loading what the full profiles show before one opens, such as while the pointer is over its button. */
export function usePrefetchDetails(): () => void {
	const client = useQueryClient();
	return () => {
		void client.prefetchQuery(details);
	};
}

/** The units of the catalogue by their ids. Empty until the catalogue has loaded. */
export function useDatasheets(): ReadonlyMap<string, Unit> {
	return useCatalogue().datasheets;
}

/** The stratagems of the catalogue by their ids. Empty until the catalogue has loaded. */
export function useStratagems(): ReadonlyMap<string, Stratagem> {
	return useCatalogue().stratagems;
}

const NO_DETACHMENTS: Detachment[] = [];

/** Every detachment, by name. Empty until the catalogue has loaded. */
export function useDetachments(): Detachment[] {
	return useCatalogue().data?.detachments ?? NO_DETACHMENTS;
}

/** The detachments of the catalogue by their ids. Empty until the catalogue has loaded. */
export function useDetachmentsById(): ReadonlyMap<string, Detachment> {
	return useCatalogue().detachments;
}
