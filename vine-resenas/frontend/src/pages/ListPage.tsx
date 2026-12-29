import { useEffect, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import ProductCard from '../components/ProductCard';
import { CONTENIDO_CHIPS, ESTADO_CHIPS, buildListQuery, emptyMessage } from '../lib/filters';
import { LEGACY_PARAM, SEARCH_PARAM, parseSelection, takeScroll, withSelection } from '../lib/listState';
import { getCounts, getProducts } from '../services/api';
import type { Counts, ProductSummary, Selection } from '../types';

/**
 * Both filter rows and the search live in the URL (`/?estado=listo&contenido=sin_multimedia&q=cable`), so
 * Back/Forward restore them, a link can be shared, and the detail page can return to exactly this view.
 */
export default function ListPage() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const selection = parseSelection(params);
  const { estado, contenido } = selection;
  const q = params.get(SEARCH_PARAM) ?? '';

  const [search, setSearch] = useState(q);
  const [products, setProducts] = useState<ProductSummary[] | null>(null);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scrollRestored = useRef(false);

  // Old `?filtro=` bookmarks are rewritten in place to the current parameters.
  useEffect(() => {
    if (!params.has(LEGACY_PARAM)) return;
    setParams(withSelection(params, parseSelection(params)), { replace: true });
  }, [params, setParams]);

  // URL -> input (Back/Forward changes q from outside).
  useEffect(() => {
    setSearch(q);
  }, [q]);

  // input -> URL, debounced; replace so typing does not fill the history.
  useEffect(() => {
    if (search === q) return;
    const t = setTimeout(() => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (search.trim()) next.set(SEARCH_PARAM, search);
          else next.delete(SEARCH_PARAM);
          return next;
        },
        { replace: true },
      );
    }, 300);
    return () => clearTimeout(t);
  }, [search, q, setParams]);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    getProducts(buildListQuery({ estado, contenido }, q))
      .then((p) => !cancelled && setProducts(p))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [estado, contenido, q]);

  useEffect(() => {
    // Same search and selection as the list, so each chip's number equals the cards shown when it is picked.
    let cancelled = false;
    getCounts(buildListQuery({ estado, contenido }, q))
      .then((c) => !cancelled && setCounts(c))
      .catch(() => !cancelled && setCounts(null));
    return () => {
      cancelled = true;
    };
  }, [estado, contenido, q]);

  // Coming back from a detail page: put the scroll where it was, once the cards exist.
  useEffect(() => {
    if (products === null || scrollRestored.current) return;
    scrollRestored.current = true;
    const y = takeScroll(`${location.pathname}${location.search}`);
    if (y !== null) requestAnimationFrame(() => window.scrollTo(0, y));
  }, [products, location.pathname, location.search]);

  const chipRow = <T extends string>(
    name: string,
    className: string,
    chips: { value: T; label: string }[],
    selected: T,
    totals: Record<T, number> | undefined,
    pick: (value: T) => Selection,
  ) => (
    <div className={`chips ${className}`} role="group" aria-label={name}>
      {chips.map((c) => (
        <button
          key={c.value}
          type="button"
          aria-pressed={selected === c.value}
          className={`chip${selected === c.value ? ' chip--on' : ''}`}
          onClick={() => setParams(withSelection(params, pick(c.value)))}
        >
          {totals ? `${c.label} (${totals[c.value]})` : c.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="page">
      <AppHeader title="Vine Reseñas" />
      <main className="content">
        <input
          type="search"
          className="input"
          placeholder="Buscar por título o ASIN"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Buscar"
        />
        {chipRow('Estado', 'chips--estado', ESTADO_CHIPS, estado, counts?.chips?.estado, (value) => ({
          ...selection,
          estado: value,
        }))}
        {chipRow('Contenido', 'chips--contenido', CONTENIDO_CHIPS, contenido, counts?.chips?.contenido, (value) => ({
          ...selection,
          contenido: value,
        }))}
        {error && <p className="error">{error}</p>}
        {products === null && !error && <p className="muted">Cargando…</p>}
        {products?.length === 0 && <p className="muted">{emptyMessage(selection, q)}</p>}
        <div className="cards">
          {products?.map((p) => <ProductCard key={p.asin} product={p} />)}
        </div>
      </main>
    </div>
  );
}
