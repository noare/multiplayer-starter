import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AppShell } from '@/components/app-shell';
import { DataModelView } from '@/components/data-model-view';
import { cfg } from '@/lib/config';
import { loadDataModel, DATA_MODEL_DOC_PATH } from '@/lib/data-model';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: `Customer data model · ${cfg.brand.name}`,
};

/**
 * Model rendering of the configured data map (cfg.content.dataModelDoc). The
 * markdown doc is the source of truth, edited on its doc page like any other
 * doc; this page reads it per request and lays every line item out as a record,
 * by category, with customer type and Day 1 as lenses.
 */
export default async function DataModelPage() {
  if (!cfg.modules.dataModel) notFound();
  const model = await loadDataModel();
  return (
    <AppShell>
      {model && model.categories.length > 0 ? (
        <DataModelView model={model} docPath={DATA_MODEL_DOC_PATH} />
      ) : (
        <div className="mx-auto max-w-2xl px-6 py-16 text-sm text-ink-600">
          Couldn&apos;t load the data model ({DATA_MODEL_DOC_PATH}).{' '}
          <Link href={`/doc/${DATA_MODEL_DOC_PATH}`} className="text-accent-ink underline">
            Open it as a doc
          </Link>{' '}
          instead.
        </div>
      )}
    </AppShell>
  );
}
