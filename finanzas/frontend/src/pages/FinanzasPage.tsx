import { Navigate, NavLink, useParams } from 'react-router-dom';
import BunkerLauncher from '../components/BunkerLauncher';
import ThemeToggle from '../components/ThemeToggle';
import InteresCompuestoCalculator from '../components/calculators/InteresCompuestoCalculator';
import PrestamoMaximoCalculator from '../components/calculators/PrestamoMaximoCalculator';
import AhorroNecesarioCalculator from '../components/calculators/AhorroNecesarioCalculator';
import CuotaMaximaCalculator from '../components/calculators/CuotaMaximaCalculator';
import PrecioMaximoCalculator from '../components/calculators/PrecioMaximoCalculator';
import ColchonCalculator from '../components/calculators/ColchonCalculator';
import DeudaCalculator from '../components/calculators/DeudaCalculator';
import HipotecaTinTaeCalculator from '../components/calculators/HipotecaTinTaeCalculator';
import AlquilerRentabilidadCalculator from '../components/calculators/AlquilerRentabilidadCalculator';
import AirbnbRentabilidadCalculator from '../components/calculators/AirbnbRentabilidadCalculator';
import PerdidaPoderAdquisitivoCalculator from '../components/calculators/PerdidaPoderAdquisitivoCalculator';
import BuscadorRentabilidadAlquiler from '../components/calculators/BuscadorRentabilidadAlquiler';
import AlquilerTuristico from '../components/calculators/AlquilerTuristico';
import PreciosVivienda from '../components/PreciosVivienda';
import './FinanzasPage.css';

interface CalculadoraDef {
  id: string;
  nombre: string;
  Componente: () => JSX.Element;
}

const CALCULADORAS: CalculadoraDef[] = [
  { id: 'interes-compuesto', nombre: 'Interés compuesto', Componente: InteresCompuestoCalculator },
  { id: 'prestamo-maximo', nombre: 'Préstamo máximo (×4)', Componente: PrestamoMaximoCalculator },
  { id: 'ahorro-necesario', nombre: 'Ahorro necesario', Componente: AhorroNecesarioCalculator },
  { id: 'cuota-maxima', nombre: 'Cuota máxima', Componente: CuotaMaximaCalculator },
  { id: 'precio-maximo', nombre: 'Precio máximo', Componente: PrecioMaximoCalculator },
  { id: 'colchon', nombre: 'Colchón de seguridad', Componente: ColchonCalculator },
  { id: 'deuda', nombre: 'Deuda buena vs. mala', Componente: DeudaCalculator },
  { id: 'hipoteca-tin-tae', nombre: 'Hipoteca: TIN vs. TAE', Componente: HipotecaTinTaeCalculator },
  { id: 'alquiler-rentabilidad', nombre: 'Comprar para alquilar', Componente: AlquilerRentabilidadCalculator },
  { id: 'airbnb-rentabilidad', nombre: 'Invertir para Airbnb', Componente: AirbnbRentabilidadCalculator },
  {
    id: 'perdida-poder-adquisitivo',
    nombre: 'Pérdida de poder adquisitivo',
    Componente: PerdidaPoderAdquisitivoCalculator,
  },
  { id: 'precios-vivienda', nombre: 'Precios de vivienda por provincia', Componente: PreciosVivienda },
  {
    id: 'rentabilidad-zona',
    nombre: 'Rentabilidad de alquiler por zona',
    Componente: BuscadorRentabilidadAlquiler,
  },
  {
    id: 'alquiler-turistico',
    nombre: 'Alquiler turístico (Airbnb)',
    Componente: AlquilerTuristico,
  },
];

export default function FinanzasPage() {
  const { calculadoraId } = useParams<{ calculadoraId: string }>();
  const actual = CALCULADORAS.find((c) => c.id === calculadoraId);

  // Sin id, o con uno que no existe, se va a la primera (URL canónica incluida).
  if (!actual) return <Navigate to={`/${CALCULADORAS[0].id}`} replace />;
  const Calculadora = actual.Componente;

  return (
    <div className="finanzas-layout">
      <header className="finanzas-header">
        <div className="finanzas-header-left">
          <h1 className="finanzas-header-titulo">Finanzas</h1>
        </div>
        <div className="finanzas-header-right">
          <ThemeToggle />
          <BunkerLauncher />
        </div>
      </header>

      <div className="finanzas-body">
        <nav className="finanzas-tabs" aria-label="Calculadoras">
          {CALCULADORAS.map((c) => (
            <NavLink
              key={c.id}
              to={`/${c.id}`}
              className={({ isActive }) => `finanzas-tab${isActive ? ' finanzas-tab--activa' : ''}`}
            >
              {c.nombre}
            </NavLink>
          ))}
        </nav>

        <main className="finanzas-contenido">
          <Calculadora />
        </main>
      </div>
    </div>
  );
}
