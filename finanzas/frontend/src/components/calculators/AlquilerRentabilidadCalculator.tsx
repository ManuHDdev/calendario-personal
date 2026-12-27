import { useState, type FormEvent } from 'react';
import CalculatorCard from '../CalculatorCard';
import NumberField from '../NumberField';
import SerieAnualChart from './SerieAnualChart';
import {
  calcularAlquilerRentabilidad,
  simularProyeccionAlquiler,
  type AlquilerRentabilidadResultado,
  type ProyeccionAlquilerResultado,
} from '../../lib/calculators';
import { formatEUR } from '../../lib/format';

const CLASE_VEREDICTO: Record<AlquilerRentabilidadResultado['veredicto'], string> = {
  'Merece la pena': 'buena',
  Dudoso: 'dudosa',
  'No merece la pena': 'mala',
};

// Mínimo de imprevistos cuando hay reforma (la reforma casi nunca sale al precio previsto).
const IMPREVISTOS_MINIMO_REFORMA = 3000;

export default function AlquilerRentabilidadCalculator() {
  const [precioVivienda, setPrecioVivienda] = useState('150000');
  const [entradaPct, setEntradaPct] = useState('20');
  const [gastosCompraPct, setGastosCompraPct] = useState('11');
  const [gastosReforma, setGastosReforma] = useState('0');
  const [imprevistosReformaPct, setImprevistosReformaPct] = useState('10');
  const [mueblesCoste, setMueblesCoste] = useState('5000');
  const [revisionTecnicaCoste, setRevisionTecnicaCoste] = useState('350');
  const [seguroImpagoPct, setSeguroImpagoPct] = useState('3.5');
  const [tasaBasuraAnual, setTasaBasuraAnual] = useState('64');
  const [derramasAnual, setDerramasAnual] = useState('300');
  const [tipoMarginalPct, setTipoMarginalPct] = useState('30');
  const [reduccionIrpfPct, setReduccionIrpfPct] = useState('50');
  const [amortizacionPct, setAmortizacionPct] = useState('3');
  const [porcentajeConstruccionPct, setPorcentajeConstruccionPct] = useState('70');
  const [tinHipotecaPct, setTinHipotecaPct] = useState('3');
  const [plazoHipotecaAnios, setPlazoHipotecaAnios] = useState('25');
  const [alquilerMensual, setAlquilerMensual] = useState('750');
  const [ibiAnual, setIbiAnual] = useState('300');
  const [comunidadMensual, setComunidadMensual] = useState('40');
  const [seguroHogarAnual, setSeguroHogarAnual] = useState('150');
  const [mantenimientoPctAnual, setMantenimientoPctAnual] = useState('0.8');
  const [gestoriaPctAlquiler, setGestoriaPctAlquiler] = useState('0');
  const [tasaVacioPct, setTasaVacioPct] = useState('8');
  const [umbralRentabilidadAceptablePct, setUmbralRentabilidadAceptablePct] = useState('5');
  const [resultado, setResultado] = useState<AlquilerRentabilidadResultado | null>(null);
  const [proyeccion, setProyeccion] = useState<ProyeccionAlquilerResultado | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    try {
      const input = {
        precioVivienda: Number(precioVivienda),
        entradaPct: Number(entradaPct),
        gastosCompraPct: Number(gastosCompraPct),
        gastosReforma: gastosReforma ? Number(gastosReforma) : 0,
        imprevistosReformaPct: Number(imprevistosReformaPct || 0),
        imprevistosMinimo: IMPREVISTOS_MINIMO_REFORMA,
        mueblesCoste: Number(mueblesCoste || 0),
        revisionTecnicaCoste: Number(revisionTecnicaCoste || 0),
        seguroImpagoPct: Number(seguroImpagoPct || 0),
        tasaBasuraAnual: Number(tasaBasuraAnual || 0),
        derramasAnual: Number(derramasAnual || 0),
        tipoMarginalPct: Number(tipoMarginalPct || 0),
        reduccionIrpfPct: Number(reduccionIrpfPct || 0),
        amortizacionPct: Number(amortizacionPct || 0),
        porcentajeConstruccionPct: Number(porcentajeConstruccionPct || 0),
        tinHipotecaPct: Number(tinHipotecaPct),
        plazoHipotecaAnios: Number(plazoHipotecaAnios),
        alquilerMensual: Number(alquilerMensual),
        ibiAnual: ibiAnual ? Number(ibiAnual) : 0,
        comunidadMensual: comunidadMensual ? Number(comunidadMensual) : 0,
        seguroHogarAnual: seguroHogarAnual ? Number(seguroHogarAnual) : 0,
        mantenimientoPctAnual: Number(mantenimientoPctAnual),
        gestoriaPctAlquiler: Number(gestoriaPctAlquiler),
        tasaVacioPct: Number(tasaVacioPct),
        umbralRentabilidadAceptablePct: Number(umbralRentabilidadAceptablePct),
      };
      const r = calcularAlquilerRentabilidad(input);
      setResultado(r);
      setProyeccion(simularProyeccionAlquiler(input));
    } catch (err) {
      setResultado(null);
      setProyeccion(null);
      setError(err instanceof Error ? err.message : 'Datos inválidos');
    }
  };

  return (
    <CalculatorCard
      titulo="Comprar para alquilar"
      descripcion="Rentabilidad real de una vivienda como inversión: cash-on-cash return sobre lo que realmente pones de tu bolsillo."
      ancho="amplio"
      onSubmit={handleSubmit}
      error={error}
      resultado={
        resultado && (
          <>
            <div className="resultado-linea resultado-principal">
              <span>Inversión inicial necesaria</span>
              <strong>{formatEUR(resultado.inversionInicial)}</strong>
            </div>
            <div className="resultado-linea">
              <span>· Entrada ({entradaPct}% del precio)</span>
              <strong>{formatEUR(resultado.entradaEuros)}</strong>
            </div>
            <div className="resultado-linea">
              <span>· Gastos de compra ({gastosCompraPct}%)</span>
              <strong>{formatEUR(resultado.gastosCompraEuros)}</strong>
            </div>
            {resultado.gastosReformaEuros > 0 && (
              <div className="resultado-linea">
                <span>· Reforma</span>
                <strong>{formatEUR(resultado.gastosReformaEuros)}</strong>
              </div>
            )}
            {resultado.imprevistosEuros > 0 && (
              <div className="resultado-linea">
                <span>· Imprevistos de la reforma</span>
                <strong>{formatEUR(resultado.imprevistosEuros)}</strong>
              </div>
            )}
            {resultado.mueblesEuros > 0 && (
              <div className="resultado-linea">
                <span>· Muebles y equipamiento</span>
                <strong>{formatEUR(resultado.mueblesEuros)}</strong>
              </div>
            )}
            {resultado.revisionTecnicaEuros > 0 && (
              <div className="resultado-linea">
                <span>· Revisión técnica</span>
                <strong>{formatEUR(resultado.revisionTecnicaEuros)}</strong>
              </div>
            )}
            <p className="calculator-help-text">
              Es lo que tiene que salir de tu bolsillo antes de recibir las llaves; el resto ({formatEUR(resultado.capitalPrestamo)}) lo financia el banco. No incluye un colchón de emergencia: si quieres tenerlo, súmalo aparte.
            </p>
            <div className="resultado-linea">
              <span>Cashflow mensual neto</span>
              <strong>{formatEUR(resultado.cashflowMensualNeto)}</strong>
            </div>
            <div className="resultado-linea">
              <span>Cashflow anual neto</span>
              <strong>{formatEUR(resultado.cashflowAnualNeto)}</strong>
            </div>
            <div className="resultado-linea">
              <span>Rentabilidad bruta anual</span>
              <strong>{resultado.rentabilidadBrutaAnualPct.toFixed(2)}%</strong>
            </div>
            <div className="resultado-linea resultado-principal">
              <span>Rentabilidad neta sobre inversión (cash-on-cash), anual</span>
              <strong>{resultado.rentabilidadNetaSobreInversionPct.toFixed(2)}%</strong>
            </div>
            <div className="resultado-linea">
              <span>ROI sin apalancamiento (como si pagaras al contado)</span>
              <strong>{resultado.roiSinApalancamientoPct.toFixed(2)}%</strong>
            </div>
            <div className="resultado-linea">
              <span>Rentabilidad neta sobre el coste total (sin hipoteca)</span>
              <strong>{resultado.rentabilidadNetaSobreCosteTotalPct.toFixed(2)}%</strong>
            </div>
            <p className="calculator-help-text">
              (Alquiler cobrado − gastos anuales) ÷ coste total de adquisición ({formatEUR(resultado.costeTotalAdquisicion)}:
              precio, gastos de compra, reforma, imprevistos, muebles y revisión).
            </p>
            {Number(tipoMarginalPct) > 0 && (
              <>
                <div className="resultado-linea">
                  <span>IRPF estimado del año 1</span>
                  <strong>{formatEUR(resultado.irpfAnualEstimado)}</strong>
                </div>
                <div className="resultado-linea">
                  <span>Cashflow anual tras IRPF (año 1)</span>
                  <strong>{formatEUR(resultado.cashflowAnualTrasIrpf)}</strong>
                </div>
                <div className="resultado-linea">
                  <span>Rentabilidad neta tras IRPF (año 1)</span>
                  <strong>{resultado.rentabilidadNetaTrasIrpfPct.toFixed(2)}%</strong>
                </div>
                <p className="calculator-help-text">
                  Base = alquiler cobrado − gastos − intereses del año 1 ({formatEUR(resultado.interesesAnio1)}) −
                  amortización ({formatEUR(resultado.amortizacionFiscalAnual)}) = {formatEUR(resultado.baseIrpfAnio1)}. El
                  veredicto y la proyección año a año NO descuentan el IRPF (los intereses bajan cada año, así que solo
                  se estima el primero). Es una estimación, no una declaración.
                </p>
              </>
            )}
            <p className="calculator-help-text">
              Con apalancamiento usa el cashflow real tras hipoteca y gastos, sobre lo que realmente pones de tu
              bolsillo. Sin apalancamiento es la renta anual efectiva sobre el coste total de compra, sin restar
              gastos ni cuota — útil para comparar el inmueble en sí, sin el efecto de cómo lo financies.
            </p>
            <p className={`resultado-veredicto ${CLASE_VEREDICTO[resultado.veredicto]}`}>
              {resultado.veredicto}
            </p>
            <p className="calculator-help-text">{resultado.mensaje}</p>

            {proyeccion && (
              <>
                <p className="calculator-help-text">
                  Cuando termines de pagar (año {plazoHipotecaAnios}), el cashflow anual sube a{' '}
                  {formatEUR(proyeccion.cashflowAnualTrasHipoteca)} (
                  {formatEUR(proyeccion.cashflowMensualTrasHipoteca)}/mes) — ya no hay cuota que pagar.
                </p>
                <div className="resultado-linea">
                  <span>Retorno total acumulado en {plazoHipotecaAnios} años (no es una tasa anual)</span>
                  <strong>{proyeccion.retornoTotalFinalSobreInversionPct.toFixed(2)}% sobre tu inversión inicial</strong>
                </div>
                <div className="resultado-linea resultado-principal">
                  <span>Ese mismo retorno, anualizado (comparable con la rentabilidad de arriba)</span>
                  <strong>{proyeccion.retornoTotalAnualizadoPct.toFixed(2)}% / año</strong>
                </div>
                <p className="calculator-help-text">
                  El retorno acumulado suma TODOS los años de la hipoteca de golpe (incluye el préstamo entero ya
                  amortizado, que suele ser varias veces tu inversión inicial), por eso sale un número mucho más
                  grande que la rentabilidad anual de arriba — no son la misma magnitud. La versión anualizada sí
                  lo es: es la tasa anual constante que, compuesta durante {plazoHipotecaAnios} años, da el mismo
                  resultado final.
                </p>

                <SerieAnualChart
                  datos={proyeccion.años.map((a) => ({ año: a.año, valor: a.patrimonioNetoAcumulado }))}
                  ayuda="Cómo crece tu patrimonio neto en la vivienda (precio de compra menos hipoteca pendiente) a lo largo de los años — rueda del ratón para acercar/alejar, arrastra para desplazarte."
                />

                <details className="calculator-desglose">
                  <summary>Ver proyección año a año hasta pagar la hipoteca</summary>
                  <div className="calculator-desglose-tabla-wrap">
                    <table className="calculator-desglose-tabla">
                      <thead>
                        <tr>
                          <th>Año</th>
                          <th>Cashflow del año</th>
                          <th>Capital amortizado</th>
                          <th>Patrimonio neto acumulado</th>
                          <th>Retorno total acumulado</th>
                          <th>Retorno sobre inversión</th>
                        </tr>
                      </thead>
                      <tbody>
                        {proyeccion.años.map((añoProyeccion) => (
                          <tr key={añoProyeccion.año}>
                            <td>{añoProyeccion.año}</td>
                            <td>{formatEUR(añoProyeccion.cashflowAnualNeto)}</td>
                            <td>{formatEUR(añoProyeccion.capitalAmortizadoAño)}</td>
                            <td>{formatEUR(añoProyeccion.patrimonioNetoAcumulado)}</td>
                            <td>{formatEUR(añoProyeccion.retornoTotalAcumulado)}</td>
                            <td>{añoProyeccion.retornoTotalSobreInversionPct.toFixed(2)}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </>
            )}
          </>
        )
      }
    >
      <NumberField label="Precio de la vivienda" suffix="€" value={precioVivienda} onChange={setPrecioVivienda} />
      <p className="calculator-help-text">El precio de compra del inmueble que quieres alquilar.</p>

      <NumberField label="Entrada" suffix="%" value={entradaPct} onChange={setEntradaPct} />
      <p className="calculator-help-text">
        % del precio que pagas al contado (el banco financia el resto). A más entrada, menos hipoteca y menos
        cuota, pero también más dinero tuyo inmovilizado.
      </p>

      <NumberField label="Gastos de compra" suffix="%" value={gastosCompraPct} onChange={setGastosCompraPct} />
      <p className="calculator-help-text">
        Notaría, registro, impuestos de transmisión y gestoría de la compra. En Extremadura (ITP del 8 %) sale
        en torno al 11 %, porque en pisos baratos los gastos fijos pesan más; en otras comunidades suele rondar el 10 %.
      </p>

      <NumberField
        label="Reforma necesaria (opcional)"
        suffix="€"
        value={gastosReforma}
        onChange={setGastosReforma}
        required={false}
      />
      <p className="calculator-help-text">
        Obras para dejar la vivienda lista para alquilar (cocina, baño, pintura, instalaciones…). Se paga al
        contado, fuera de la hipoteca: se suma a la inversión inicial y al coste total de compra. Déjalo a 0 si
        el piso ya está en condiciones.
      </p>

      <NumberField
        label="Imprevistos de la reforma"
        suffix="% de la reforma"
        value={imprevistosReformaPct}
        onChange={setImprevistosReformaPct}
        required={false}
      />
      <p className="calculator-help-text">
        Sobrecoste habitual de las obras (10-20 %), con un mínimo de {formatEUR(IMPREVISTOS_MINIMO_REFORMA)}. Solo se
        aplica si hay reforma. Estimación, no un dato oficial.
      </p>

      <NumberField
        label="Muebles y equipamiento (opcional)"
        suffix="€"
        value={mueblesCoste}
        onChange={setMueblesCoste}
        required={false}
      />
      <p className="calculator-help-text">
        Pago único. Orientativo: 500 € si el piso ya está amueblado, 3.000-8.000 € si está vacío y lo alquilas
        amueblado. Pon 0 si lo alquilas sin muebles.
      </p>

      <NumberField
        label="Revisión técnica (opcional)"
        suffix="€"
        value={revisionTecnicaCoste}
        onChange={setRevisionTecnicaCoste}
        required={false}
      />
      <p className="calculator-help-text">
        Inspección previa a la compra (instalación eléctrica, humedades, estructura). Orientativo: 200-500 €.
      </p>

      <NumberField label="TIN de la hipoteca" suffix="%" value={tinHipotecaPct} onChange={setTinHipotecaPct} />
      <p className="calculator-help-text">
        El interés que te cobra el banco por la parte financiada. Usa la calculadora "Hipoteca — TIN vs. TAE" si
        quieres afinar este número con comisiones y seguros incluidos.
      </p>

      <NumberField label="Plazo de la hipoteca" suffix="años" value={plazoHipotecaAnios} onChange={setPlazoHipotecaAnios} />
      <p className="calculator-help-text">Años para devolver la hipoteca de esta vivienda.</p>

      <NumberField label="Alquiler mensual esperado" suffix="€" value={alquilerMensual} onChange={setAlquilerMensual} />
      <p className="calculator-help-text">Lo que cobrarías de renta cada mes si la vivienda estuviera siempre alquilada.</p>

      <NumberField label="IBI anual (opcional)" suffix="€" value={ibiAnual} onChange={setIbiAnual} required={false} />
      <p className="calculator-help-text">El impuesto municipal sobre bienes inmuebles, lo paga el propietario cada año.</p>

      <NumberField
        label="Comunidad mensual (opcional)"
        suffix="€"
        value={comunidadMensual}
        onChange={setComunidadMensual}
        required={false}
      />
      <p className="calculator-help-text">La cuota mensual de la comunidad de vecinos, si el edificio la tiene.</p>

      <NumberField
        label="Seguro de hogar anual (opcional)"
        suffix="€"
        value={seguroHogarAnual}
        onChange={setSeguroHogarAnual}
        required={false}
      />
      <p className="calculator-help-text">El seguro del inmueble (no confundir con el seguro de vida vinculado a la hipoteca).</p>

      <NumberField
        label="Seguro de impago (opcional)"
        suffix="% del alquiler anual"
        value={seguroImpagoPct}
        onChange={setSeguroImpagoPct}
        required={false}
      />
      <p className="calculator-help-text">Cubre las rentas no cobradas. Suele costar un 3-5 % del alquiler anual.</p>

      <NumberField
        label="Tasa de basura anual (opcional)"
        suffix="€"
        value={tasaBasuraAnual}
        onChange={setTasaBasuraAnual}
        required={false}
      />
      <p className="calculator-help-text">Depende del municipio (el valor por defecto es la cuota de Cáceres).</p>

      <NumberField
        label="Derramas anuales (opcional)"
        suffix="€"
        value={derramasAnual}
        onChange={setDerramasAnual}
        required={false}
      />
      <p className="calculator-help-text">
        Obras de la comunidad (ascensor, fachada, tejado). Estimación: 0 € en una casa, 150-600 € en un piso. Si
        las cuentas aquí, deja el mantenimiento en torno al 0,8 %: ese campo es solo para arreglos dentro del piso.
      </p>

      <NumberField
        label="Mantenimiento/reparaciones"
        suffix="% del valor/año"
        value={mantenimientoPctAnual}
        onChange={setMantenimientoPctAnual}
      />
      <p className="calculator-help-text">
        Lo que estimas gastar al año en arreglos y desgaste (grifería, pintura, electrodomésticos…). El 1% del
        valor de la vivienda es una regla habitual del sector.
      </p>

      <NumberField
        label="Gestoría de alquileres"
        suffix="% del alquiler"
        value={gestoriaPctAlquiler}
        onChange={setGestoriaPctAlquiler}
      />
      <p className="calculator-help-text">
        Si contratas a una agencia para que gestione el alquiler (buscar inquilino, cobros, incidencias), su
        comisión suele ser un % de la renta. Déjalo a 0 si lo gestionas tú mismo.
      </p>

      <NumberField label="Tasa de vacío esperada" suffix="%" value={tasaVacioPct} onChange={setTasaVacioPct} />
      <p className="calculator-help-text">
        % del año que esperas que la vivienda esté vacía entre inquilinos (buscando uno nuevo, reformando…). El
        8% equivale a, aproximadamente, un mes sin alquilar al año (criterio prudente; con estudiantes el verano
        puede dejarlo corto).
      </p>

      <NumberField label="Tipo marginal del IRPF" suffix="%" value={tipoMarginalPct} onChange={setTipoMarginalPct} />
      <p className="calculator-help-text">
        Lo que pagas por el último euro que ganas; depende de tu sueldo (30 % es un valor medio). Pon 0 para no
        estimar el IRPF.
      </p>

      <NumberField label="Reducción del IRPF" suffix="%" value={reduccionIrpfPct} onChange={setReduccionIrpfPct} />
      <p className="calculator-help-text">
        Reducción sobre el rendimiento neto del alquiler de vivienda: 50 % con carácter general; 60-90 % en casos
        especiales (rehabilitada, zona tensionada con rebaja de renta). 0 % en alquiler de temporada. Las reglas han
        cambiado varias veces: confírmalo en la AEAT para tu contrato.
      </p>

      <NumberField label="Amortización fiscal anual" suffix="%" value={amortizacionPct} onChange={setAmortizacionPct} />
      <p className="calculator-help-text">Hacienda deja deducir un 3 % anual del valor de la construcción.</p>

      <NumberField
        label="Parte de construcción del coste"
        suffix="%"
        value={porcentajeConstruccionPct}
        onChange={setPorcentajeConstruccionPct}
      />
      <p className="calculator-help-text">
        El suelo no se amortiza. Si no lo sabes, usa 70 % (estimación); el recibo del IBI trae el reparto real
        entre suelo y construcción.
      </p>

      <NumberField
        label="Rentabilidad mínima aceptable"
        suffix="%"
        value={umbralRentabilidadAceptablePct}
        onChange={setUmbralRentabilidadAceptablePct}
      />
      <p className="calculator-help-text">
        El listón que tú decides: por debajo de este % de rentabilidad sobre lo que pones de tu bolsillo, la
        calculadora marcará la inversión como "Dudosa" aunque tenga cashflow positivo.
      </p>
    </CalculatorCard>
  );
}
