import { BrandMark } from '@/components/BrandMark';

/** The frame of the app, drawn at once: the name on top, grey shapes where the page comes. */
export function AppFrame() {
  return (
    <div className="min-h-screen bg-background text-foreground lg:flex">
      <div className="hidden lg:flex w-64 flex-col border-e border-hairline bg-surface p-6 space-y-6">
        <span className="flex items-center gap-2">
          <BrandMark className="h-6 w-6 shrink-0 text-primary" />
          <span className="text-base font-semibold tracking-tight text-foreground">CarHub</span>
        </span>
        <div className="space-y-3 pt-4">
          <div className="h-9 w-full bg-surface-raised rounded-lg animate-pulse" />
          <div className="h-9 w-full bg-surface-raised rounded-lg animate-pulse" />
          <div className="h-9 w-full bg-surface-raised rounded-lg animate-pulse" />
          <div className="h-9 w-full bg-surface-raised rounded-lg animate-pulse" />
        </div>
      </div>
      <div className="flex h-14 items-center gap-2 border-b border-hairline bg-surface px-4 lg:hidden">
        <BrandMark className="h-6 w-6 shrink-0 text-primary" />
        <span className="text-base font-semibold tracking-tight text-foreground">CarHub</span>
      </div>
      <div className="flex-1 space-y-4 p-4 lg:space-y-6 lg:p-8">
        <div className="h-8 w-48 bg-surface-raised rounded-lg animate-pulse lg:h-10" />
        <div className="grid grid-cols-3 gap-2 md:grid-cols-4 md:gap-4">
          <div className="h-24 bg-surface-raised rounded-xl animate-pulse md:h-28" />
          <div className="h-24 bg-surface-raised rounded-xl animate-pulse md:h-28" />
          <div className="h-24 bg-surface-raised rounded-xl animate-pulse md:h-28" />
          <div className="hidden h-28 bg-surface-raised rounded-xl animate-pulse md:block" />
        </div>
        <div className="h-64 bg-surface-raised rounded-xl animate-pulse" />
      </div>
    </div>
  );
}
