import { Skeleton } from "@/components/ui/skeleton";

export function MessageDetailSkeleton() {
	return (
		<div class="h-full space-y-6 p-6">
			<div class="flex justify-between">
				<Skeleton class="h-9 w-9 rounded-full" />
				<Skeleton class="h-9 w-48" />
			</div>
			<Skeleton class="h-8 w-3/5" />
			<div class="flex items-start gap-3 border-b border-neutral-100 pb-5">
				<Skeleton class="h-10 w-10 rounded-full" />
				<div class="flex-1 space-y-2">
					<Skeleton class="h-4 w-48" />
					<Skeleton class="h-3 w-32" />
				</div>
				<Skeleton class="h-3 w-28" />
			</div>
			<div class="space-y-3">
				<Skeleton class="h-4 w-full" />
				<Skeleton class="h-4 w-11/12" />
				<Skeleton class="h-4 w-4/5" />
				<Skeleton class="h-4 w-5/6" />
			</div>
		</div>
	);
}
