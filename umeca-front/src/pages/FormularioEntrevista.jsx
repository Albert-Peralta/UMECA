import { useState, useRef, useEffect, useCallback } from 'react';
import { toUpperNoAccent } from '../utils/text';
import { crearEntrevista } from '../api/entrevistasApi';
import { getImputados, getImputadoById } from '../api/imputadosApi';
import { useFormGuard } from '../context/FormGuardContext';
import './FormularioEntrevista.css';
import './FormularioEvaluacion.css';
import './Imputados.css';

const ESTADO_CURP = {
    'Aguascalientes':'AS','Baja California':'BC','Baja California Sur':'BS','Campeche':'CC',
    'Chiapas':'CS','Chihuahua':'CH','Ciudad de México':'DF','Coahuila':'CL','Colima':'CM',
    'Durango':'DG','Estado de México':'MC','Guanajuato':'GT','Guerrero':'GR','Hidalgo':'HG',
    'Jalisco':'JC','Michoacán':'MN','Morelos':'MS','Nayarit':'NT','Nuevo León':'NL',
    'Oaxaca':'OC','Puebla':'PL','Querétaro':'QT','Quintana Roo':'QR','San Luis Potosí':'SP',
    'Sinaloa':'SL','Sonora':'SR','Tabasco':'TC','Tamaulipas':'TS','Tlaxcala':'TL',
    'Veracruz':'VZ','Yucatán':'YN','Zacatecas':'ZS','Extranjero':'NE',
};

const limpiar = str => (str || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^A-Z]/g,'');

const primeraVocal  = str => { const s=limpiar(str).slice(1); for(const c of s) if('AEIOU'.includes(c)) return c; return 'X'; };
const primerConsonante = str => { const s=limpiar(str).slice(1); for(const c of s) if(!'AEIOU'.includes(c)) return c; return 'X'; };

/**
 * Genera los primeros 15 caracteres del CURP a partir de los datos del imputado.
 * No incluye el dígito verificador ni la homoclave (se usan solo como sugerencia).
 * Devuelve cadena vacía si faltan campos obligatorios.
 */
const generarCURP = ({ nombre, apPaterno, apMaterno, fechaNacimiento, estadoNacimiento, genero }) => {
    if (!nombre || !apPaterno || !fechaNacimiento || !estadoNacimiento) return '';
    const n  = limpiar(nombre);
    const ap = limpiar(apPaterno);
    const am = limpiar(apMaterno);
    const [yyyy, mm, dd] = (fechaNacimiento || '').split('-');
    if (!yyyy || !mm || !dd) return '';
    const aa = yyyy.slice(2);
    const sexo = genero === 'Femenino' ? 'M' : genero === 'Masculino' ? 'H' : 'X';
    const edo = ESTADO_CURP[estadoNacimiento] || 'XX';
    const L1 = ap[0]   || 'X';
    const L2 = primeraVocal(ap);
    const L3 = am[0]   || 'X';
    const L4 = n[0]    || 'X';
    const C1 = primerConsonante(ap);
    const C2 = primerConsonante(am) || 'X';
    const C3 = primerConsonante(n);
    return `${L1}${L2}${L3}${L4}${aa}${mm}${dd}${sexo}${edo}${C1}${C2}${C3}`;
};

const ESTADOS_MX = [
    'Aguascalientes','Baja California','Baja California Sur','Campeche','Chiapas','Chihuahua',
    'Ciudad de México','Coahuila','Colima','Durango','Estado de México','Guanajuato','Guerrero',
    'Hidalgo','Jalisco','Michoacán','Morelos','Nayarit','Nuevo León','Oaxaca','Puebla','Querétaro',
    'Quintana Roo','San Luis Potosí','Sinaloa','Sonora','Tabasco','Tamaulipas','Tlaxcala',
    'Veracruz','Yucatán','Zacatecas','Extranjero',
];

const initialForm = {
    folio: '',
    causaPenal: '',
    libro: '',
    foja: '',
    estado: 'PENDIENTE',
    curp: '',
    nombre: '',
    apPaterno: '',
    apMaterno: '',
    telefonoCasa: '',
    celular: '',
    email: '',
    fechaNacimiento: '',
    edad: '',
    municipio: '',
    estadoNacimiento: '',
    estadoExtranjero: '',
    pais: 'México',
    enfermedad: '',
    gradoEstudios: '',
    genero: '',
    complexion: '',
    estatura: '',
    colorOjos: '',
    cejas: '',
    tezPiel: '',
    colorCabello: '',
    tamLabios: '',
    senasCara: '',
    tieneTatuajes: false,
    alias: '',
    documentosMigratorios: [],
    estadoCivil: '',
    estadoCivilOtro: '',
    grupoVulnerable: '',
    grupoVulnerableOtro: '',
    conoceVictima: false,
    telVictima: '',
    nombreVictima: '',
    domicilioVictima: '',
    relacionVictima: '',
    relacionVictimaOtro: '',
    empresa: '',
    telEmpresa: '',
    salarioMensual: '',
    puesto: '',
    nombreJefe: '',
    horarioTrabajo: '',
    domicilioTrabajo: '',
    ultimoEmpleo: '',
    tratamientoAdicciones: false,
    tratamientoAdiccionesEsp: '',
    familiaresExterior: false,
    familiaresExteriorEsp: '',
    cuentaConDefensor: false,
    defensorNombre: '',
    defensorTelefono: '',
    defensorCorreo: '',
    tipoSeguimiento: '',
};

const seccionTitulo = (titulo) => (
    <div className="fe-seccion-titulo">
        <h3>{titulo}</h3>
    </div>
);

const campo = (label, children, err = false, errMsg = null) => (
    <div className={`fe-campo${err ? ' fe-campo-error' : ''}`}>
        <label>{label}</label>
        {children}
        {err && <span className="fe-campo-error-msg">{errMsg || 'Este campo es obligatorio'}</span>}
    </div>
);

/**
 * Formulario de entrevista de encuadre (documento inicial del expediente).
 *
 * Comportamiento clave:
 * - **Draft auto-save**: se guarda en localStorage ante cualquier cambio real
 *   (detectado comparando contra initialForm). Al montar se ofrece recuperarlo.
 * - **CURP auto-generado**: se recalcula con {@link generarCURP} al cambiar nombre,
 *   apellidos, fecha de nacimiento, estado o género, a menos que el usuario lo
 *   haya editado manualmente ({@code curpManual = true}).
 * - **Domicilios dinámicos**: el primer domicilio es obligatorio; se pueden agregar
 *   más. Cada uno incluye campo de coordenadas y link a Google Maps.
 * - **Tatuajes**: se muestran condicionalmente cuando {@code tieneTatuajes = true}.
 * - **Sustancias**: tabla fija con las sustancias predefinidas; las columnas de
 *   detalle se deshabilitan si {@code consume = false}.
 *
 * @param {Function} onCancelar  callback al cancelar
 * @param {Function} onGuardado  callback al guardar exitosamente
 */
const FormularioEntrevista = ({ onCancelar, onGuardado }) => {
    const { setFormDirty } = useFormGuard();
    const [form, setForm] = useState(initialForm);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [errores, setErrores] = useState({});
    const [fotoPreview, setFotoPreview] = useState(null);
    const [fotoZoom, setFotoZoom] = useState(false);
    const fotoInputRef = useRef(null);
    const [domicilios, setDomicilios] = useState([{ calle: '', numero: '', colonia: '', ciudad: '', municipio: '', estado: '', cp: '', tipoDomicilio: '', tipoDomicilioOtro: '', coordenadas: '', anios: '', propietario: '', diasDisponibles: '', horaDisponible: '', referencias: '', razon: '' }]);
    const [tatuajes, setTatuajes] = useState([{ parteCuerpo: '', descripcion: '' }]);
    const SUSTANCIAS_FIJAS = ['BEBIDAS ALCOHÓLICAS', 'MARIHUANA', 'COCAÍNA', 'PIEDRA', 'METANFETAMINAS', 'CRISTAL', 'Otra'];
    const [consumoSustancias, setConsumoSustancias] = useState(
        SUSTANCIAS_FIJAS.map(s => ({ sustancia: s, consume: null, otraEsp: '', desde: '', periodicidad: '', cantidad: '', fechaUltimoConsumo: '' }))
    );
    const [personasHabita, setPersonasHabita] = useState([{ nombre: '', parentesco: '', edad: '', telefono: '', escolaridad: '', ocupacion: '' }]);
    const [referencias, setReferencias] = useState([{ nombre: '', parentesco: '', edad: '', telefono: '', direccion: '' }]);

    const [showConfirmTipo, setShowConfirmTipo] = useState(false);

    // Registrar formulario como activo cuando el usuario empieza a llenar
    useEffect(() => {
        setFormDirty(true);
        return () => setFormDirty(false);
    }, []);
    const [curpManual, setCurpManual] = useState(false);
    const [tieneDraft, setTieneDraft] = useState(false);
    const [draftGuardadoEn, setDraftGuardadoEn] = useState(null);

    // Buscador de imputado existente
    const [impBusq, setImpBusq] = useState('');
    const [impOpts, setImpOpts] = useState([]);
    const [impRecientes, setImpRecientes] = useState([]);
    const [showRecientes, setShowRecientes] = useState(false);
    const [impSelId, setImpSelId] = useState(null);
    const [impYaTieneEntrevista, setImpYaTieneEntrevista] = useState(false);
    const [impDuplicado, setImpDuplicado] = useState(null); // imputado existente con mismo nombre
    const [impDuplicadoEntrevistas, setImpDuplicadoEntrevistas] = useState([]);

    const draftKey = 'umeca-draft-entrevista-nuevo';

    /**
     * Retorna true si el formulario tiene al menos un campo que difiere del valor por defecto
     * definido en initialForm. Más preciso que FormularioEvaluacion porque compara contra
     * los defaults explícitos, evitando falsos positivos con cadenas vacías o false.
     */
    const formTieneContenido = (f) => {
        if (!f) return false;
        // Comparar contra initialForm — solo hay contenido si algún campo difiere del valor por defecto
        return Object.keys(initialForm).some(k => {
            const v = f[k];
            const def = initialForm[k];
            if (v === def) return false;
            if (v === null || v === undefined || v === '' || v === false) return false;
            return true;
        });
    };

    const borrarDraft = () => {
        localStorage.removeItem(draftKey);
        localStorage.removeItem(draftKey + '-meta');
        setTieneDraft(false);
        setDraftGuardadoEn(null);
    };

    const recuperarDraft = () => {
        try {
            const raw = localStorage.getItem(draftKey);
            if (!raw) return;
            const { form: f, domicilios: d, tatuajes: t, consumoSustancias: cs, personasHabita: ph, referencias: r } = JSON.parse(raw);
            setForm(f);
            if (d) setDomicilios(d);
            if (t) setTatuajes(t);
            if (cs) setConsumoSustancias(cs);
            if (ph) setPersonasHabita(ph);
            if (r) setReferencias(r);
            setTieneDraft(false);
        } catch { borrarDraft(); }
    };

    useEffect(() => {
        const raw = localStorage.getItem(draftKey);
        const meta = localStorage.getItem(draftKey + '-meta');
        if (!raw) return;
        try {
            const parsed = JSON.parse(raw);
            if (formTieneContenido(parsed.form)) { setTieneDraft(true); setDraftGuardadoEn(meta); }
            else { localStorage.removeItem(draftKey); localStorage.removeItem(draftKey + '-meta'); }
        } catch { localStorage.removeItem(draftKey); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (!formTieneContenido(form)) return;
        const draft = { form, domicilios, tatuajes, consumoSustancias, personasHabita, referencias };
        localStorage.setItem(draftKey, JSON.stringify(draft));
        const ahora = new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
        localStorage.setItem(draftKey + '-meta', ahora);
        setDraftGuardadoEn(ahora);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [form, domicilios, tatuajes, consumoSustancias, personasHabita, referencias]);

    // Carga sugerencias al enfocar: primero los sin entrevista, luego los que ya tienen (hasta 5)
    useEffect(() => {
        getImputados().then(res => {
            if (res.data.ok) {
                const activos = (res.data.data || []).filter(i => !i.fallecido && !i.carpetaCerrada);
                const sinEnt = activos.filter(i => (i.totalEntrevistas ?? 0) === 0);
                const conEnt = activos.filter(i => (i.totalEntrevistas ?? 0) > 0);
                setImpRecientes([...sinEnt, ...conEnt].slice(0, 5));
            }
        }).catch(() => {});
    }, []);

    // Busca imputados en tiempo real mientras el usuario escribe
    const ejecutarBusqueda = (termino) => {
        if (!termino || termino.trim().length < 2) { setImpOpts([]); return; }
        getImputados(termino.trim()).then(res => {
            if (res.data.ok) setImpOpts((res.data.data || []).filter(i => !i.fallecido && !i.carpetaCerrada));
        }).catch(() => {});
    };
    useEffect(() => {
        ejecutarBusqueda(impBusq);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [impBusq]);

    // Detecta si el imputado ya existe al llenar nombre + apellido paterno sin seleccionar del buscador
    const normalizar = str => (str || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
    useEffect(() => {
        if (impSelId) { setImpDuplicado(null); return; }
        const nombre = normalizar(form.nombre);
        const apPaterno = normalizar(form.apPaterno);
        const apMaterno = normalizar(form.apMaterno);
        if (nombre.length < 2 || apPaterno.length < 2) { setImpDuplicado(null); return; }
        // Buscar por nombre y filtrar por apellido en el frontend
        getImputados(form.nombre.trim()).then(res => {
            if (!res.data.ok) return;
            const encontrado = (res.data.data || []).find(i => {
                if (i.fallecido || i.carpetaCerrada) return false;
                if (normalizar(i.nombre) !== nombre) return false;
                if (normalizar(i.apPaterno) !== apPaterno) return false;
                // Si el materno ya fue escrito, también debe coincidir
                if (apMaterno.length >= 2 && normalizar(i.apMaterno) !== apMaterno) return false;
                return true;
            });
            setImpDuplicado(encontrado || null);
        }).catch(() => {});
    }, [form.nombre, form.apPaterno, form.apMaterno, impSelId]);

    // Carga las entrevistas del imputado duplicado para mostrarlas en el aviso
    useEffect(() => {
        if (!impDuplicado) { setImpDuplicadoEntrevistas([]); return; }
        getImputadoById(impDuplicado.id).then(res => {
            if (res.data.ok) setImpDuplicadoEntrevistas(res.data.data.entrevistas || []);
        }).catch(() => {});
    }, [impDuplicado]);

    const seleccionarImp = async (imp) => {
        setImpBusq('');
        setImpOpts([]);
        setShowRecientes(false);
        setImpSelId(imp.id);
        setImpYaTieneEntrevista(false);
        setImpDuplicado(null);
        // Pre-llena nombre completo y causa penal del imputado seleccionado
        setForm(prev => ({
            ...prev,
            nombre: imp.nombre || prev.nombre,
            apPaterno: imp.apPaterno || prev.apPaterno,
            apMaterno: imp.apMaterno || prev.apMaterno,
            causaPenal: imp.causaPenal || prev.causaPenal,
        }));
        // Solo vincula el ID — causa penal puede editarse si la nueva causa es distinta
        // Verificar si ya tiene entrevistas con la misma causa penal
        try {
            const res = await getImputadoById(imp.id);
            if (res.data.ok && res.data.data.entrevistas?.length > 0) {
                const causaPenalImp = imp.causaPenal?.trim().toLowerCase();
                const tieneConMismaCausa = res.data.data.entrevistas.some(e =>
                    e.causaPenal?.trim().toLowerCase() === causaPenalImp
                );
                setImpYaTieneEntrevista(tieneConMismaCausa);
            }
        } catch { /* sin bloqueo */ }
    };

    // Auto-genera CURP cuando cambian los campos clave, salvo que el usuario lo haya editado manualmente
    useEffect(() => {
        if (curpManual) return;
        const generado = generarCURP(form);
        if (generado) set('curp', generado);
    }, [form.nombre, form.apPaterno, form.apMaterno, form.fechaNacimiento, form.estadoNacimiento, form.genero]);

    const hoy = new Date().toISOString().split('T')[0];
    const maxFechaNac = (() => {
        const d = new Date(); d.setFullYear(d.getFullYear() - 18); return d.toISOString().split('T')[0];
    })();

    const set = (key, val) => setForm(prev => ({ ...prev, [key]: val }));

    const handleFechaNacimiento = (fecha) => {
        set('fechaNacimiento', fecha);
        if (fecha) {
            const hoyDate = new Date();
            const nac = new Date(fecha);
            let edad = hoyDate.getFullYear() - nac.getFullYear();
            const m = hoyDate.getMonth() - nac.getMonth();
            if (m < 0 || (m === 0 && hoyDate.getDate() < nac.getDate())) edad--;
            set('edad', edad >= 0 ? edad : '');
        } else {
            set('edad', '');
        }
    };

    const handleFotoChange = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => setFotoPreview(ev.target.result);
        reader.readAsDataURL(file);
    };

    const setTatuaje = (i, key, val) => {
        const nuevos = [...tatuajes];
        nuevos[i][key] = typeof val === 'string' ? toUpperNoAccent(val) : val;
        setTatuajes(nuevos);
    };

    /**
     * Valida los campos obligatorios (causa penal, nombre, apellido, tipo de seguimiento),
     * construye el payload convirtiendo strings vacíos a null (Spring no puede deserializar
     * "" como LocalDate) y envía la entrevista. Borra el draft al guardar exitosamente.
     */
    // ── Validación reutilizable ────────────────────────────────────────────
    const validarFormulario = () => {
        const soloDigitos = v => !v || /^[\d\s\-\+()]+$/.test(v);
        const emailValido  = v => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
        const estaVacio    = v => !v || (typeof v === 'string' && !v.trim());
        const tieneDecimal = v => v !== '' && v !== null && v !== undefined && String(v).includes('.');
        const fueraRango   = (v, min, max) => v !== '' && v !== null && v !== undefined && !isNaN(Number(v)) && (Number(v) < min || Number(v) > max);

        // Calcular edad desde fechaNacimiento si existe
        let edadCalculada = null;
        if (form.fechaNacimiento) {
            edadCalculada = new Date().getFullYear() - new Date(form.fechaNacimiento).getFullYear();
            const m = new Date() - new Date(new Date(form.fechaNacimiento).setFullYear(new Date().getFullYear()));
            if (m < 0) edadCalculada--;
        }

        return {
            // Obligatorios
            causaPenal:      estaVacio(form.causaPenal),
            nombre:          estaVacio(form.nombre),
            apPaterno:       estaVacio(form.apPaterno),
            apMaterno:       estaVacio(form.apMaterno),
            tipoSeguimiento: !form.tipoSeguimiento,
            // Numéricos
            estatura:        (tieneDecimal(form.estatura)) || fueraRango(form.estatura, 50, 250),
            salarioMensual:  form.salarioMensual !== '' && form.salarioMensual !== null && !isNaN(Number(form.salarioMensual)) && Number(form.salarioMensual) < 0,
            // Edad mínima 18
            fechaNacimiento: edadCalculada !== null && edadCalculada < 18,
            // Formato email
            email:           !emailValido(form.email),
            // CURP: no se valida longitud porque se genera automáticamente sin los últimos 3 dígitos
            curp:            false,
            // Teléfonos: solo dígitos/espacios/guiones
            telefonoCasa:    !soloDigitos(form.telefonoCasa),
            celular:         !soloDigitos(form.celular),
            telVictima:      !soloDigitos(form.telVictima),
            telEmpresa:      !soloDigitos(form.telEmpresa),
        };
    };

    const MENSAJES_ERROR = {
        causaPenal:      'La causa penal es obligatoria.',
        nombre:          'El nombre es obligatorio.',
        apPaterno:       'El apellido paterno es obligatorio.',
        apMaterno:       'El apellido materno es obligatorio.',
        tipoSeguimiento: 'Debes seleccionar un tipo de seguimiento (MC o SCP).',
        estatura:        'La estatura debe ser en centímetros sin punto decimal (ej. 170, no 1.70).',
        salarioMensual:  'El salario mensual no puede ser negativo.',
        fechaNacimiento: 'El imputado debe ser mayor de 18 años.',
        email:           'El formato del correo electrónico no es válido.',
        curp:            'La CURP debe tener exactamente 18 caracteres.',
        telefonoCasa:    'El teléfono de casa solo debe contener dígitos.',
        celular:         'El celular solo debe contener dígitos.',
        telVictima:      'El teléfono de la víctima solo debe contener dígitos.',
        telEmpresa:      'El teléfono de la empresa solo debe contener dígitos.',
    };

    const handleGuardar = async () => {
        if (impDuplicado && !impSelId) {
            setError(`Este imputado ya está registrado en el sistema. Selecciónalo desde el buscador para vincularlo a su expediente.`);
            document.querySelector('.fev-aviso-sin-entrevista')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
        }
        // ── Validación frontend ────────────────────────────────────────────
        const nuevosErrores = validarFormulario();
        setErrores(nuevosErrores);
        const primerError = Object.keys(nuevosErrores).find(k => nuevosErrores[k]);
        if (primerError) {
            setError(MENSAJES_ERROR[primerError] || 'Por favor corrige los campos marcados en rojo.');
            const el = document.getElementById(`fe-${primerError}`);
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
        }
        setLoading(true);
        setError('');
        setErrores({});
        try {
            const payload = Object.fromEntries(
                Object.entries({
                    ...form,
                    // Asegurar que estatura sea entero o null
                    estatura: form.estatura !== '' && form.estatura !== null && form.estatura !== undefined
                        ? Math.round(Number(form.estatura))
                        : null,
                    imputadoId: impSelId || null,
                    documentosMigratorios: form.documentosMigratorios.join(', ') || null,
                    tatuajesJson: form.tieneTatuajes && tatuajes.some(t => t.parteCuerpo || t.descripcion)
                        ? JSON.stringify(tatuajes.filter(t => t.parteCuerpo || t.descripcion))
                        : null,
                    domicilios,
                    consumoSustancias,
                    personasHabita,
                    referencias,
                    fotoImputado: fotoPreview
                }).map(([k, v]) => [k, v === '' ? null : v])
            );
            const res = await crearEntrevista(payload);
            if (res.data.ok) {
                borrarDraft();
                setFormDirty(false);
                onGuardado();
            } else {
                setError(res.data.message || 'Error al guardar la entrevista');
            }
        } catch (e) {
            const status = e.response?.status;
            const msg = e.response?.data?.message || e.response?.data?.error || e.message;
            if (status === 403)
                setError('No tienes permiso para realizar esta acción. Verifica que tu sesión esté activa y que tengas el rol correcto.');
            else if (status === 400)
                setError(msg || 'Datos inválidos. Revisa los campos del formulario.');
            else if (status === 500)
                setError('Error interno del servidor. Inténtalo de nuevo o contacta al administrador.');
            else if (!navigator.onLine)
                setError('Sin conexión a internet. Verifica tu red e intenta de nuevo.');
            else
                setError(msg || 'Error al guardar la entrevista. Inténtalo de nuevo.');
        }
        setLoading(false);
    };

    const agregarDomicilio = () => {
        setDomicilios([...domicilios, { calle: '', numero: '', colonia: '', ciudad: '', municipio: '', estado: '', cp: '', tipoDomicilio: '', tipoDomicilioOtro: '', coordenadas: '', anios: '', propietario: '', diasDisponibles: '', horaDisponible: '', referencias: '', razon: '' }]);
    };

    const setDomicilio = (i, key, val) => {
        const nuevos = [...domicilios];
        const SELECT_KEYS = ['tipoDomicilio'];
        nuevos[i][key] = typeof val === 'string' && !SELECT_KEYS.includes(key) ? toUpperNoAccent(val) : val;
        setDomicilios(nuevos);
    };

    return (
        <div className="fe-container">
            {/* Barra fija superior */}
            <div className="fe-topbar">
                <span className="fe-topbar-titulo">Nueva Entrevista de Encuadre</span>
                <button className="fe-btn-cancelar" onClick={onCancelar}>← Cancelar y Volver</button>
            </div>

            {/* Banner borrador */}
            {tieneDraft && (
                <div style={{ background: '#fff8e1', border: '1px solid #ffe082', borderRadius: 8, padding: '10px 18px', margin: '12px 24px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, fontSize: 13 }}>
                    <span style={{ color: '#7b5e00' }}>
                        <i className="bi bi-floppy2-fill" style={{ marginRight: 6 }} />
                        Tienes un borrador guardado {draftGuardadoEn ? `a las ${draftGuardadoEn}` : ''}. ¿Deseas recuperarlo?
                    </span>
                    <div style={{ display: 'flex', gap: 8 }}>
                        <button onClick={recuperarDraft} style={{ background: '#f9a825', border: 'none', color: '#fff', borderRadius: 6, padding: '5px 14px', cursor: 'pointer', fontWeight: 600, fontSize: 12 }}>
                            <i className="bi bi-arrow-counterclockwise" /> Recuperar
                        </button>
                        <button onClick={borrarDraft} style={{ background: 'none', border: '1px solid #ccc', borderRadius: 6, padding: '5px 14px', cursor: 'pointer', fontSize: 12, color: '#666' }}>
                            Descartar
                        </button>
                    </div>
                </div>
            )}

            {/* Indicador auto-guardado */}
            {draftGuardadoEn && !tieneDraft && (
                <div style={{ textAlign: 'right', fontSize: 11, color: '#888', padding: '4px 28px 0' }}>
                    <i className="bi bi-cloud-check" style={{ marginRight: 4, color: '#4caf50' }} />
                    Borrador guardado a las {draftGuardadoEn}
                </div>
            )}

            {/* ── Buscador de imputado existente ── */}
            <div className="fev-buscar-bloque" style={{ margin: '12px 0 0' }}>
                <div className="fev-buscar-label">
                    <i className="bi bi-person-fill-check"></i>
                    Busca al imputado si ya está registrado en el sistema para vincularlo al expediente
                </div>
                <div className="fev-buscar-row">
                    <i className="bi bi-search fev-search-icon"></i>
                    <input
                        placeholder="Buscar por nombre o causa penal..."
                        value={impBusq}
                        onChange={e => { setImpBusq(e.target.value); setShowRecientes(false); }}
                        onFocus={() => { if (!impBusq.trim()) setShowRecientes(true); }}
                        onBlur={() => setTimeout(() => { setShowRecientes(false); setImpOpts([]); }, 200)}
                    />
                    {/* Resultados de búsqueda */}
                    {impOpts.length > 0 && (
                        <ul className="fev-imp-opts">
                            {impOpts.map(imp => (
                                <li key={imp.id} onClick={() => seleccionarImp(imp)}>
                                    <div className="fev-imp-opt-nombre"><strong>{imp.nombre} {imp.apPaterno} {imp.apMaterno || ''}</strong></div>
                                    <div className="fev-imp-opt-meta">
                                        <span className="fev-imp-causa">{imp.causaPenal}</span>
                                        {(imp.totalEntrevistas ?? 0) === 0
                                            ? <span className="fev-imp-sin-ent"><i className="bi bi-journal-x"></i> Sin entrevista</span>
                                            : <span className="fev-imp-tiene-ent"><i className="bi bi-journal-check"></i> Con entrevista</span>
                                        }
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                    {/* Recientes al enfocar */}
                    {showRecientes && impOpts.length === 0 && impRecientes.length > 0 && (
                        <ul className="fev-imp-opts">
                            <li className="fev-imp-opts-header"><i className="bi bi-exclamation-circle"></i> Pendientes de entrevista</li>
                            {impRecientes.map(imp => (
                                <li key={imp.id} onClick={() => seleccionarImp(imp)}>
                                    <div className="fev-imp-opt-nombre"><strong>{imp.nombre} {imp.apPaterno} {imp.apMaterno || ''}</strong></div>
                                    <div className="fev-imp-opt-meta">
                                        <span className="fev-imp-causa">{imp.causaPenal}</span>
                                        {(imp.totalEntrevistas ?? 0) === 0
                                            ? <span className="fev-imp-sin-ent"><i className="bi bi-journal-x"></i> Sin entrevista</span>
                                            : <span className="fev-imp-tiene-ent"><i className="bi bi-journal-check"></i> Con entrevista</span>
                                        }
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
                {/* Aviso: imputado ya existe pero no fue seleccionado del buscador */}
                {impDuplicado && !impSelId && (
                    <div className="fev-aviso-sin-entrevista" style={{ borderColor: '#dc2626', background: '#fef2f2', flexDirection: 'column', alignItems: 'flex-start', gap: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%' }}>
                            <i className="bi bi-exclamation-triangle-fill" style={{ color: '#dc2626', fontSize: 18, flexShrink: 0 }}></i>
                            <div style={{ flex: 1 }}>
                                <strong>Este imputado ya está registrado en el sistema.</strong>
                                <span> Selecciónalo desde el buscador para vincularlo a su expediente existente.</span>
                            </div>
                            <button className="fev-btn-limpiar" onClick={() => {
                                const termino = `${form.nombre} ${form.apPaterno}`.trim();
                                setImpBusq(termino);
                                ejecutarBusqueda(termino);
                            }}>
                                <i className="bi bi-search"></i> Buscar
                            </button>
                        </div>
                        <div style={{ width: '100%', borderTop: '1px solid #fca5a5', paddingTop: 8 }}>
                            <p style={{ fontSize: 12, fontWeight: 600, color: '#991b1b', marginBottom: 6 }}>
                                <i className="bi bi-person-fill" style={{ marginRight: 4 }}></i>
                                {[impDuplicado?.nombre, impDuplicado?.apPaterno, impDuplicado?.apMaterno].filter(Boolean).join(' ')}
                            </p>
                            {impDuplicadoEntrevistas.length > 0 && (
                                <>
                                    <p style={{ fontSize: 12, fontWeight: 600, color: '#991b1b', marginBottom: 6 }}>
                                        <i className="bi bi-journal-text"></i> Entrevistas registradas ({impDuplicadoEntrevistas.length}):
                                    </p>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                        {impDuplicadoEntrevistas.map(ent => (
                                            <div key={ent.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, background: '#fff1f1', borderRadius: 6, padding: '5px 10px', flexWrap: 'wrap' }}>
                                                <span><span style={{ color: '#9ca3af', fontSize: 11 }}>Folio: </span><span style={{ fontWeight: 700, color: '#7f1d1d' }}>{ent.folio || '—'}</span></span>
                                                <span style={{ color: '#e5e7eb' }}>|</span>
                                                <span><span style={{ color: '#9ca3af', fontSize: 11 }}>Causa penal: </span><span style={{ color: '#374151' }}>{ent.causaPenal || '—'}</span></span>
                                                <span style={{ color: '#e5e7eb' }}>|</span>
                                                <span><span style={{ color: '#9ca3af', fontSize: 11 }}>Fecha: </span><span style={{ color: '#374151' }}>{ent.fechaRegistro || '—'}</span></span>
                                                <span style={{ color: '#e5e7eb' }}>|</span>
                                                <span style={{
                                                    fontWeight: 600,
                                                    color: ent.estado === 'COMPLETADO' ? '#065f46' : '#92400e',
                                                    background: ent.estado === 'COMPLETADO' ? '#d1fae5' : '#fef3c7',
                                                    borderRadius: 4, padding: '1px 7px', fontSize: 11
                                                }}>{ent.estado}</span>
                                                {ent.tipoSeguimiento && (
                                                    <>
                                                        <span style={{ color: '#e5e7eb' }}>|</span>
                                                        <span><span style={{ color: '#9ca3af', fontSize: 11 }}>Tipo: </span><span style={{ color: '#4b5563' }}>{ent.tipoSeguimiento}</span></span>
                                                    </>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                )}
                {/* Imputado seleccionado sin entrevista (situación normal al crear) */}
                {impSelId && !impYaTieneEntrevista && (
                    <div className="fev-prellenado-row">
                        <p className="fev-prellenado-aviso"><i className="bi bi-check-circle-fill"></i> Imputado vinculado al expediente</p>
                        <button className="fev-btn-limpiar" onClick={() => {
                            setImpSelId(null); setImpYaTieneEntrevista(false);
                            setForm(prev => ({ ...prev, causaPenal: '', nombre: '', apPaterno: '', apMaterno: '', delito: '' }));
                        }}><i className="bi bi-x-circle"></i> Cambiar</button>
                    </div>
                )}
                {/* Aviso: ya tiene entrevista */}
                {impYaTieneEntrevista && (
                    <div className="fev-aviso-sin-entrevista">
                        <i className="bi bi-exclamation-triangle-fill"></i>
                        <div>
                            <strong>Este imputado ya tiene una entrevista de encuadre registrada.</strong>
                            <span> Se creará una nueva entrevista vinculada al mismo expediente.</span>
                        </div>
                        <button className="fev-btn-limpiar" onClick={() => {
                            setImpSelId(null); setImpYaTieneEntrevista(false);
                            setForm(prev => ({ ...prev, causaPenal: '', nombre: '', apPaterno: '', apMaterno: '', delito: '' }));
                        }}><i className="bi bi-x-circle"></i> Cambiar</button>
                    </div>
                )}
            </div>

            <div className="fe-titulo-principal">
                {/* <h2>ENTREVISTA DE ENCUADRE</h2> */}
                <div className="fe-libro-foja">
                    <div className="fe-campo-inline">
                        <label>FOLIO:</label>
                        <input value={form.folio} onChange={e => set('folio', e.target.value)} placeholder="Ej. ENT-2026-001" style={{ minWidth: 180 }} />
                    </div>
                    <div className="fe-campo-inline">
                        <label>LIBRO:</label>
                        <input value={form.libro} onChange={e => set('libro', e.target.value)} />
                    </div>
                    <div className="fe-campo-inline">
                        <label>FOJA:</label>
                        <input value={form.foja} onChange={e => set('foja', e.target.value)} />
                    </div>
                    <div className="fe-campo-inline">
                        <label>ESTADO:</label>
                        <select value={form.estado} onChange={e => set('estado', e.target.value)} style={{ borderRadius: 6, border: '1px solid #d1d5db', padding: '4px 8px', fontSize: 13, fontWeight: 600, color: form.estado === 'COMPLETADO' ? '#065f46' : '#92400e', background: form.estado === 'COMPLETADO' ? '#d1fae5' : '#fef3c7' }}>
                            <option value="PENDIENTE">Pendiente</option>
                            <option value="COMPLETADO">Completado</option>
                        </select>
                    </div>
                </div>
            </div>

            {error && <div className="fe-error">{error}</div>}

            {seccionTitulo('DATOS GENERALES')}
            <div className="fe-grid-2">
                {campo('Fecha de Registro', <input type="date" value={form.fechaRegistro} max={hoy} onChange={e => set('fechaRegistro', e.target.value)} />)}
                {campo('Causa Penal *', <input id="fe-causaPenal" maxLength={100} value={form.causaPenal} onChange={e => { set('causaPenal', toUpperNoAccent(e.target.value)); setErrores(p => ({...p, causaPenal: false})); }} placeholder="Causa penal" />, errores.causaPenal)}
            </div>

            {/* Foto del imputado */}
            <div className="fe-foto-row">
                <div
                    className="fe-foto-wrap"
                    onClick={() => !fotoPreview && fotoInputRef.current?.click()}
                    title={fotoPreview ? '' : 'Subir foto'}
                    style={{ cursor: fotoPreview ? 'default' : 'pointer' }}
                >
                    {fotoPreview
                        ? <img src={fotoPreview} alt="Foto" className="fe-foto-img" onClick={() => setFotoZoom(true)} title="Click para ampliar" style={{ cursor: 'zoom-in' }} />
                        : <div className="fe-foto-placeholder"><i className="bi bi-person-fill"></i></div>
                    }
                    {!fotoPreview && <div className="fe-foto-overlay"><i className="bi bi-camera-fill"></i></div>}
                    <input type="file" accept="image/*" ref={fotoInputRef} style={{ display: 'none' }} onChange={handleFotoChange} />
                </div>
                <div className="fe-foto-info">
                    <span className="fe-foto-label">Fotografía del imputado</span>
                    {fotoPreview && <small>Click en la imagen para ampliar</small>}
                </div>
                {fotoPreview && (
                    <button type="button" className="fe-foto-quitar" onClick={() => setFotoPreview(null)} title="Quitar foto">
                        <i className="bi bi-x-circle"></i> Quitar
                    </button>
                )}
            </div>

            {/* Zoom foto formulario */}
            {fotoZoom && fotoPreview && (
                <div className="imp-zoom-overlay" onClick={() => setFotoZoom(false)}>
                    <img src={fotoPreview} alt="Foto ampliada" className="imp-zoom-img" />
                    <button className="imp-zoom-close" onClick={() => setFotoZoom(false)}><i className="bi bi-x-lg"></i></button>
                </div>
            )}

            <div className="fe-grid-3">
                {campo('Nombre(s) *', <input id="fe-nombre" maxLength={100} value={form.nombre} onChange={e => { set('nombre', toUpperNoAccent(e.target.value)); setErrores(p => ({...p, nombre: false})); }} />, errores.nombre)}
                {campo('Apellido Paterno *', <input id="fe-apPaterno" maxLength={100} value={form.apPaterno} onChange={e => { set('apPaterno', toUpperNoAccent(e.target.value)); setErrores(p => ({...p, apPaterno: false})); }} />, errores.apPaterno)}
                {campo('Apellido Materno *', <input id="fe-apMaterno" maxLength={100} value={form.apMaterno} onChange={e => { set('apMaterno', toUpperNoAccent(e.target.value)); setErrores(p => ({...p, apMaterno: false})); }} />, errores.apMaterno)}
            </div>
            <div className="fe-grid-4" style={{marginTop: '14px'}}>
                {campo('Fecha de Nacimiento', <input id="fe-fechaNacimiento" type="date" value={form.fechaNacimiento} max={maxFechaNac} onChange={e => { handleFechaNacimiento(e.target.value); setErrores(p => ({...p, fechaNacimiento: false})); }} />, errores.fechaNacimiento, 'El imputado debe ser mayor de 18 años.')}
                {campo('Edad', <input type="number" value={form.edad} readOnly style={{background:'#f5f5f5', cursor:'not-allowed'}} title="Se calcula automáticamente" />)}
                {campo('Municipio', <input maxLength={100} value={form.municipio} onChange={e => set('municipio', toUpperNoAccent(e.target.value))} />)}
                {campo('Estado', (
                    <select value={form.estadoNacimiento} onChange={e => { set('estadoNacimiento', e.target.value); setCurpManual(false); }}>
                        <option value="">Seleccionar...</option>
                        {ESTADOS_MX.map(s => <option key={s}>{s}</option>)}
                    </select>
                ))}
            </div>
            {form.estadoNacimiento === 'Extranjero' && (
                <div className="fe-grid-2">
                    {campo('País de origen', <input value={form.pais === 'México' ? '' : form.pais} onChange={e => set('pais', toUpperNoAccent(e.target.value))} placeholder="Especificar país" />)}
                    {campo('Lugar de procedencia', <input value={form.estadoExtranjero} onChange={e => set('estadoExtranjero', toUpperNoAccent(e.target.value))} placeholder="Ciudad / Estado / Región" />)}
                </div>
            )}
            <div style={{marginTop: '14px'}}>
                {campo('CURP',
                    <div style={{position:'relative'}}>
                        <input
                            id="fe-curp"
                            value={form.curp}
                            onChange={e => { setCurpManual(true); set('curp', e.target.value); setErrores(p => ({...p, curp: false})); }}
                            className="fe-input-full"
                            placeholder="Se genera automáticamente"
                            maxLength={18}
                            style={{textTransform:'uppercase', paddingRight: curpManual ? 100 : 0}}
                        />
                        {curpManual && (
                            <button
                                type="button"
                                onClick={() => { setCurpManual(false); set('curp', generarCURP(form) || ''); }}
                                style={{position:'absolute', right:6, top:'50%', transform:'translateY(-50%)', fontSize:11, padding:'2px 8px', background:'#e8f5e9', border:'1px solid #376842', borderRadius:4, color:'#376842', cursor:'pointer'}}
                            >↺ Regenerar</button>
                        )}
                    </div>
                , errores.curp, 'La CURP debe tener exactamente 18 caracteres.')}
            </div>
            <div className="fe-grid-2" style={{marginTop: '14px'}}>
                {campo('Teléfono Casa', <input id="fe-telefonoCasa" maxLength={20} value={form.telefonoCasa} onChange={e => { set('telefonoCasa', e.target.value); setErrores(p => ({...p, telefonoCasa: false})); }} />, errores.telefonoCasa, 'Solo dígitos, espacios o guiones (ej. 777 123 4567).')}
                {campo('Celular', <input id="fe-celular" maxLength={20} value={form.celular} onChange={e => { set('celular', e.target.value); setErrores(p => ({...p, celular: false})); }} />, errores.celular, 'Solo dígitos, espacios o guiones (ej. 777 123 4567).')}
            </div>
            <div style={{marginTop: '14px'}}>
                {campo('E-mail', <input id="fe-email" type="email" maxLength={150} value={form.email} onChange={e => { set('email', e.target.value); setErrores(p => ({...p, email: false})); }} className="fe-input-full" />, errores.email, 'El formato del correo no es válido (ej. nombre@dominio.com).')}
            </div>
            <div className="fe-grid-3" style={{marginTop: '14px'}}>
                {campo('País', <input maxLength={100} value={form.pais} onChange={e => set('pais', toUpperNoAccent(e.target.value))} />)}
                {campo('Enfermedad', <input maxLength={200} value={form.enfermedad} onChange={e => set('enfermedad', e.target.value)} />)}
                {campo('Grado de Estudios', (
                    <select value={form.gradoEstudios} onChange={e => set('gradoEstudios', e.target.value)}>
                        <option value="">Seleccionar...</option>
                        <option>Sin estudios</option>
                        <option>Primaria</option>
                        <option>Secundaria</option>
                        <option>Bachillerato / Preparatoria</option>
                        <option>Carrera técnica</option>
                        <option>Normal (Formación docente)</option>
                        <option>Licenciatura</option>
                        <option>Posgrado</option>
                    </select>
                ))}
            </div>

            {seccionTitulo('DATOS BIOMÉTRICOS')}
            <div className="fe-grid-2">
                {campo('Género', (
                    <select value={form.genero} onChange={e => set('genero', e.target.value)}>
                        <option value="">Seleccionar...</option>
                        <option>Masculino</option>
                        <option>Femenino</option>
                        <option>No binario</option>
                        <option>Prefiero no decir</option>
                    </select>
                ))}
                {campo('Complexión', (
                    <select value={form.complexion} onChange={e => set('complexion', e.target.value)}>
                        <option value="">Seleccionar...</option>
                        <option>Delgada</option>
                        <option>Regular</option>
                        <option>Robusta</option>
                        <option>Obesa</option>
                    </select>
                ))}
            </div>
            <div className="fe-grid-2">
                {campo('Estatura (cm)', <input id="fe-estatura" type="number" step="1" min="50" max="250" value={form.estatura} onChange={e => { set('estatura', e.target.value); setErrores(p => ({...p, estatura: false})); }} placeholder="ej. 170" />, errores.estatura, 'Sin punto decimal, en centímetros (ej. 170, no 1.70). Rango válido: 50–250.')}
                {campo('Tamaño y Color de Ojos', <input maxLength={50} value={form.colorOjos} onChange={e => set('colorOjos', toUpperNoAccent(e.target.value))} />)}
            </div>
            <div className="fe-grid-3">
                {campo('Cejas', (
                    <select value={form.cejas} onChange={e => set('cejas', e.target.value)}>
                        <option value="">Seleccionar...</option>
                        <option>Delgadas</option>
                        <option>Medianas</option>
                        <option>Gruesas</option>
                        <option>Arqueadas</option>
                        <option>Rectas</option>
                    </select>
                ))}
                {campo('Tez de Piel', (
                    <select value={form.tezPiel} onChange={e => set('tezPiel', e.target.value)}>
                        <option value="">Seleccionar...</option>
                        <option>Clara</option>
                        <option>Morena clara</option>
                        <option>Morena</option>
                        <option>Morena oscura</option>
                        <option>Negra</option>
                    </select>
                ))}
                {campo('Color y Tamaño de Cabello', <input maxLength={50} value={form.colorCabello} onChange={e => set('colorCabello', toUpperNoAccent(e.target.value))} />)}
            </div>
            <div className="fe-grid-2">
                {campo('Tamaño de Labios', (
                    <select value={form.tamLabios} onChange={e => set('tamLabios', e.target.value)}>
                        <option value="">Seleccionar...</option>
                        <option>Delgados</option>
                        <option>Medianos</option>
                        <option>Gruesos</option>
                    </select>
                ))}
                {campo('Señas en la Cara', <input maxLength={200} value={form.senasCara} onChange={e => set('senasCara', toUpperNoAccent(e.target.value))} />)}
            </div>

            <div className="fe-radio-grupo">
                <label>¿Tiene tatuajes?</label>
                <div className="fe-radio-opciones">
                    <label><input type="radio" checked={form.tieneTatuajes === true} onChange={() => set('tieneTatuajes', true)} /> Sí</label>
                    <label><input type="radio" checked={form.tieneTatuajes === false} onChange={() => set('tieneTatuajes', false)} /> No</label>
                </div>
            </div>

            {form.tieneTatuajes && (
                <div className="fe-tatuajes">
                    <table className="fe-tatuajes-table">
                        <thead>
                            <tr>
                                <th>Parte del Cuerpo</th>
                                <th>Descripción del Tatuaje/Cicatriz</th>
                                <th></th>
                            </tr>
                        </thead>
                        <tbody>
                            {tatuajes.map((t, i) => (
                                <tr key={i}>
                                    <td><input value={t.parteCuerpo} onChange={e => setTatuaje(i, 'parteCuerpo', e.target.value)} placeholder="Ej: Brazo izquierdo" /></td>
                                    <td><input value={t.descripcion} onChange={e => setTatuaje(i, 'descripcion', e.target.value)} placeholder="Descripción detallada" /></td>
                                    <td>
                                        {tatuajes.length > 1 && (
                                            <button className="fe-btn-eliminar-dom" onClick={() => setTatuajes(tatuajes.filter((_, idx) => idx !== i))}>✕</button>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <button className="fe-btn-agregar-dom" onClick={() => setTatuajes([...tatuajes, { parteCuerpo: '', descripcion: '' }])}>
                        + Agregar fila
                    </button>
                </div>
            )}

            <div className="fe-grid-2">
                {campo('Alias', <input maxLength={100} value={form.alias} onChange={e => set('alias', toUpperNoAccent(e.target.value))} />)}
                {campo('Documentos Migratorios', (
                    <div className="fe-checkbox-grupo">
                        {['Visa', 'Pasaporte', 'Residencia'].map(doc => (
                            <label key={doc} className="fe-checkbox-item">
                                <input
                                    type="checkbox"
                                    checked={form.documentosMigratorios.includes(doc)}
                                    onChange={() => {
                                        const arr = form.documentosMigratorios.includes(doc)
                                            ? form.documentosMigratorios.filter(d => d !== doc)
                                            : [...form.documentosMigratorios, doc];
                                        set('documentosMigratorios', arr);
                                    }}
                                /> {doc}
                            </label>
                        ))}
                    </div>
                ))}
            </div>

            {seccionTitulo('ESTADO CIVIL Y TEMPORALIDAD')}
            <div className="fe-radio-grupo">
                <div className="fe-radio-opciones fe-radio-wrap">
                    {['Soltero', 'Casado', 'Concubinato', 'Divorciado', 'Viudo', 'Otro'].map(op => (
                        <label key={op}>
                            <input type="radio" name="estadoCivil" checked={form.estadoCivil === op} onChange={() => set('estadoCivil', op)} /> {op}
                        </label>
                    ))}
                </div>
                {form.estadoCivil === 'Otro' && (
                    <input
                        className="fe-input-full fe-esp-input"
                        placeholder="Especificar estado civil..."
                        value={form.estadoCivilOtro}
                        onChange={e => set('estadoCivilOtro', toUpperNoAccent(e.target.value))}
                        style={{ marginTop: 8 }}
                    />
                )}
            </div>

            <div className="fe-radio-grupo" style={{ marginTop: '14px' }}>
                <label>¿Te identificas con alguno de los siguientes grupos vulnerables?</label>
                <div className="fe-radio-opciones fe-radio-wrap">
                    {['Indígena', 'Afrodescendiente', 'LGBTTTIQ+', 'Discapacidad', 'Otro'].map(op => {
                        const vals = form.grupoVulnerable ? form.grupoVulnerable.split(',').map(v => v.trim()) : [];
                        const checked = vals.includes(op);
                        const toggle = () => {
                            const next = checked ? vals.filter(v => v !== op) : [...vals, op];
                            set('grupoVulnerable', next.join(', '));
                        };
                        return (
                            <label key={op}>
                                <input type="checkbox" checked={checked} onChange={toggle} /> {op}
                            </label>
                        );
                    })}
                </div>
                {form.grupoVulnerable?.split(',').map(v => v.trim()).includes('Otro') && (
                    <input
                        className="fe-input-full fe-esp-input"
                        placeholder="Especificar grupo vulnerable..."
                        value={form.grupoVulnerableOtro}
                        onChange={e => set('grupoVulnerableOtro', toUpperNoAccent(e.target.value))}
                        style={{ marginTop: 8 }}
                    />
                )}
            </div>

            {seccionTitulo('DATOS DE CONTACTO')}
            <div className="fe-radio-grupo">
                <label>¿Conoce a la víctima y/o algún dato de contacto de ella?</label>
                <div className="fe-radio-opciones">
                    <label><input type="radio" checked={form.conoceVictima === true} onChange={() => set('conoceVictima', true)} /> Sí</label>
                    <label><input type="radio" checked={form.conoceVictima === false} onChange={() => set('conoceVictima', false)} /> No</label>
                </div>
            </div>
            {form.conoceVictima && (
                <>
                    <div className="fe-grid-2">
                        {campo('Nombre de la víctima', <input maxLength={200} value={form.nombreVictima} onChange={e => set('nombreVictima', toUpperNoAccent(e.target.value))} />)}
                        {campo('Tel', <input id="fe-telVictima" maxLength={20} value={form.telVictima} onChange={e => { set('telVictima', e.target.value); setErrores(p => ({...p, telVictima: false})); }} />, errores.telVictima, 'Solo dígitos, espacios o guiones.')}
                    </div>
                    {campo('Domicilio y Referencias', <textarea value={form.domicilioVictima} onChange={e => set('domicilioVictima', toUpperNoAccent(e.target.value))} className="fe-textarea" />)}
                    <div style={{ marginTop: '14px' }}>
                    {campo('Relación con la víctima', (
                        <div className="fe-relacion-row">
                            <select value={form.relacionVictima} onChange={e => set('relacionVictima', e.target.value)}>
                                <option value="">Seleccionar...</option>
                                {['Esposo/a', 'Pareja', 'Familiar', 'Vecino/a', 'Amigo/a', 'Compañero/a de trabajo', 'Otro'].map(op => (
                                    <option key={op}>{op}</option>
                                ))}
                            </select>
                            {form.relacionVictima === 'Otro' && (
                                <input
                                    value={form.relacionVictimaOtro}
                                    onChange={e => set('relacionVictimaOtro', toUpperNoAccent(e.target.value))}
                                    placeholder="Especificar relación..."
                                    style={{ marginTop: 6 }}
                                />
                            )}
                        </div>
                    ))}
                    </div>
                </>
            )}

            {seccionTitulo('DOMICILIO')}
            {domicilios.map((dom, i) => (
                <div key={i} className="fe-domicilio-bloque">
                    <div className="fe-domicilio-header">
                        <h4>Domicilio {i + 1}</h4>
                        {i > 0 && (
                            <button className="fe-btn-eliminar-dom" onClick={() => setDomicilios(domicilios.filter((_, idx) => idx !== i))}>✕</button>
                        )}
                    </div>
                    {i > 0 && campo('Razón', <input value={dom.razon} onChange={e => setDomicilio(i, 'razon', e.target.value)} placeholder="Razón del segundo domicilio" />)}
                    <div className="fe-grid-4">
                        {campo('Calle', <input value={dom.calle} onChange={e => setDomicilio(i, 'calle', e.target.value)} />)}
                        {campo('Número', <input value={dom.numero} onChange={e => setDomicilio(i, 'numero', e.target.value)} />)}
                        {campo('Colonia', <input value={dom.colonia} onChange={e => setDomicilio(i, 'colonia', e.target.value)} />)}
                        {campo('Ciudad', <input value={dom.ciudad} onChange={e => setDomicilio(i, 'ciudad', e.target.value)} />)}
                        {campo('Municipio', <input value={dom.municipio} onChange={e => setDomicilio(i, 'municipio', e.target.value)} />)}
                        {campo('Estado', <input value={dom.estado} onChange={e => setDomicilio(i, 'estado', e.target.value)} />)}
                        {campo('C.P.', <input value={dom.cp} onChange={e => setDomicilio(i, 'cp', e.target.value)} />)}
                        <div className="fe-campo">
                            <label className="fe-label">Tipo</label>
                            <select value={dom.tipoDomicilio} onChange={e => setDomicilio(i, 'tipoDomicilio', e.target.value)} className="fe-input">
                                <option value="">Seleccionar...</option>
                                <option value="Propio">Propio</option>
                                <option value="Rentado">Rentado</option>
                                <option value="Prestado">Prestado</option>
                                <option value="Familiar">Familiar</option>
                                <option value="En comodato">En comodato</option>
                                <option value="Vecindad">Vecindad</option>
                                <option value="Albergue / Casa hogar">Albergue / Casa hogar</option>
                                <option value="Otro">Otro</option>
                            </select>
                            {dom.tipoDomicilio === 'Otro' && (
                                <input
                                    value={dom.tipoDomicilioOtro}
                                    onChange={e => setDomicilio(i, 'tipoDomicilioOtro', e.target.value)}
                                    className="fe-input"
                                    style={{ marginTop: 6 }}
                                    placeholder="Especifique el tipo..."
                                />
                            )}
                        </div>
                        <div className="fe-campo-coords-grid">
                            {/* Columna izquierda: label con hint integrado + input */}
                            <div className="fe-campo">
                                <label className="fe-label">
                                    Coordenadas <span className="fe-label-hint"> — Clic derecho en Google Maps sobre el lugar exacto → copia las coordenadas → pégalas aquí.</span>
                                </label>
                                <input
                                    value={dom.coordenadas || ''}
                                    onChange={e => setDomicilio(i, 'coordenadas', e.target.value)}
                                    className="fe-input"
                                    placeholder="ej. 18.738241, -99.227822"
                                />
                            </div>
                            {/* Columna derecha: solo botón alineado abajo */}
                            <div className="fe-campo fe-coords-btn-col">
                                <label className="fe-label" style={{visibility:'hidden', userSelect:'none'}}>·</label>
                                <a
                                    href={dom.coordenadas
                                        ? `https://www.google.com/maps?q=${dom.coordenadas.trim()}`
                                        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([dom.calle, dom.numero, dom.colonia, dom.ciudad, dom.municipio, dom.estado].filter(Boolean).join(', '))}`}
                                    target="_blank" rel="noopener noreferrer"
                                    className="fe-btn-maps fe-btn-maps-full"
                                >
                                    <i className="bi bi-geo-alt-fill" />
                                    {dom.coordenadas ? 'Abrir en Google Maps' : 'Buscar ubicación en mapa'}
                                </a>
                            </div>
                        </div>
                    </div>
                    <div className="fe-grid-4">
                        {campo('Años', <input type="number" value={dom.anios} onChange={e => setDomicilio(i, 'anios', e.target.value)} />)}
                        {campo('Propietario', <input value={dom.propietario} onChange={e => setDomicilio(i, 'propietario', e.target.value)} />)}
                        {campo('Días disponibles', <input value={dom.diasDisponibles} onChange={e => setDomicilio(i, 'diasDisponibles', e.target.value)} />)}
                        {campo('Hora disponible', <input value={dom.horaDisponible} onChange={e => setDomicilio(i, 'horaDisponible', e.target.value)} />)}
                    </div>
                    {campo('Referencias del Domicilio', <textarea value={dom.referencias} onChange={e => setDomicilio(i, 'referencias', e.target.value)} className="fe-textarea" />)}
                </div>
            ))}
            <button className="fe-btn-agregar-dom" onClick={agregarDomicilio}>+ Agregar Otro Domicilio</button>

            {seccionTitulo('PERSONAS CON LAS QUE HABITA')}
            <div className="fe-tabla-wrap">
                <table className="fe-tabla">
                    <thead>
                        <tr><th>Nombre</th><th>Parentesco</th><th>Edad</th><th>Teléfono</th><th>Escolaridad</th><th>Ocupación</th><th></th></tr>
                    </thead>
                    <tbody>
                        {personasHabita.map((p, i) => (
                            <tr key={i}>
                                <td><input value={p.nombre}      onChange={e => { const n=[...personasHabita]; n[i]={...n[i],nombre:toUpperNoAccent(e.target.value)};      setPersonasHabita(n); }} /></td>
                                <td><input value={p.parentesco}  onChange={e => { const n=[...personasHabita]; n[i]={...n[i],parentesco:toUpperNoAccent(e.target.value)};  setPersonasHabita(n); }} /></td>
                                <td><input value={p.edad}        onChange={e => { const n=[...personasHabita]; n[i]={...n[i],edad:e.target.value};        setPersonasHabita(n); }} type="number" /></td>
                                <td><input value={p.telefono}    onChange={e => { const n=[...personasHabita]; n[i]={...n[i],telefono:e.target.value};    setPersonasHabita(n); }} /></td>
                                <td>
                                    <select value={p.escolaridad} onChange={e => { const n=[...personasHabita]; n[i]={...n[i],escolaridad:e.target.value}; setPersonasHabita(n); }}>
                                        <option value="">Seleccionar...</option>
                                        {['Sin estudios','Primaria','Secundaria','Bachillerato / Preparatoria','Carrera técnica','Normal (Formación docente)','Licenciatura','Posgrado'].map(o => <option key={o}>{o}</option>)}
                                    </select>
                                </td>
                                <td><input value={p.ocupacion}   onChange={e => { const n=[...personasHabita]; n[i]={...n[i],ocupacion:toUpperNoAccent(e.target.value)};   setPersonasHabita(n); }} /></td>
                                <td>{personasHabita.length > 1 && <button className="fe-btn-eliminar-dom" onClick={() => setPersonasHabita(personasHabita.filter((_,idx)=>idx!==i))}>✕</button>}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <button className="fe-btn-agregar-dom" onClick={() => setPersonasHabita([...personasHabita, { nombre:'', parentesco:'', edad:'', telefono:'', escolaridad:'', ocupacion:'' }])}>+ Agregar fila</button>
            </div>

            {seccionTitulo('REFERENCIAS PERSONALES')}
            <div className="fe-tabla-wrap">
                <table className="fe-tabla">
                    <thead>
                        <tr><th>Nombre</th><th>Parentesco</th><th>Edad</th><th>Teléfono</th><th>Dirección</th><th></th></tr>
                    </thead>
                    <tbody>
                        {referencias.map((r, i) => (
                            <tr key={i}>
                                <td><input value={r.nombre}     onChange={e => { const n=[...referencias]; n[i]={...n[i],nombre:toUpperNoAccent(e.target.value)};     setReferencias(n); }} /></td>
                                <td><input value={r.parentesco} onChange={e => { const n=[...referencias]; n[i]={...n[i],parentesco:toUpperNoAccent(e.target.value)}; setReferencias(n); }} /></td>
                                <td><input value={r.edad}       onChange={e => { const n=[...referencias]; n[i]={...n[i],edad:e.target.value};       setReferencias(n); }} type="number" /></td>
                                <td><input value={r.telefono}   onChange={e => { const n=[...referencias]; n[i]={...n[i],telefono:e.target.value};   setReferencias(n); }} /></td>
                                <td><input value={r.direccion}  onChange={e => { const n=[...referencias]; n[i]={...n[i],direccion:toUpperNoAccent(e.target.value)};  setReferencias(n); }} /></td>
                                <td>{referencias.length > 1 && <button className="fe-btn-eliminar-dom" onClick={() => setReferencias(referencias.filter((_,idx)=>idx!==i))}>✕</button>}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <button className="fe-btn-agregar-dom" onClick={() => setReferencias([...referencias, { nombre:'', parentesco:'', edad:'', telefono:'', direccion:'' }])}>+ Agregar fila</button>
            </div>

            {seccionTitulo('INFORMACIÓN LABORAL')}
            <div className="fe-grid-3">
                {campo('Actividad laboral / Empresa', <input maxLength={200} value={form.empresa} onChange={e => set('empresa', toUpperNoAccent(e.target.value))} />)}
                {campo('Teléfono', <input id="fe-telEmpresa" maxLength={20} value={form.telEmpresa} onChange={e => { set('telEmpresa', e.target.value); setErrores(p => ({...p, telEmpresa: false})); }} />, errores.telEmpresa, 'Solo dígitos, espacios o guiones.')}
                {campo('Salario Mensual', <input id="fe-salarioMensual" type="number" min="0" value={form.salarioMensual} onChange={e => { set('salarioMensual', e.target.value); setErrores(p => ({...p, salarioMensual: false})); }} />, errores.salarioMensual, 'El salario no puede ser negativo.')}
            </div>
            <div className="fe-grid-3">
                {campo('Puesto', <input maxLength={100} value={form.puesto} onChange={e => set('puesto', toUpperNoAccent(e.target.value))} />)}
                {campo('Nombre del Jefe', <input maxLength={200} value={form.nombreJefe} onChange={e => set('nombreJefe', toUpperNoAccent(e.target.value))} />)}
                {campo('Horario', <input maxLength={50} value={form.horarioTrabajo} onChange={e => set('horarioTrabajo', toUpperNoAccent(e.target.value))} />)}
            </div>
            {campo('Domicilio', <input maxLength={300} value={form.domicilioTrabajo} onChange={e => set('domicilioTrabajo', toUpperNoAccent(e.target.value))} className="fe-input-full" />)}
            {campo('En caso de no contar con empleo, mencionar el último empleo', <textarea value={form.ultimoEmpleo} onChange={e => set('ultimoEmpleo', toUpperNoAccent(e.target.value))} className="fe-textarea" />)}

            {seccionTitulo('CONSUMO DE SUSTANCIAS')}
            <div className="fe-tabla-wrap">
                <table className="fe-tabla">
                    <thead>
                        <tr>
                            <th>Sustancia</th>
                            <th>Sí</th>
                            <th>No</th>
                            <th>Desde</th>
                            <th>Periodicidad</th>
                            <th>Cantidad</th>
                            <th>Último Consumo</th>
                        </tr>
                    </thead>
                    <tbody>
                        {consumoSustancias.map((row, i) => (
                            <tr key={i}>
                                <td>
                                    <strong>{row.sustancia}</strong>
                                    {row.sustancia === 'Otra' && row.consume && (
                                        <input style={{marginTop:'4px',display:'block'}} placeholder="¿Cuál?" value={row.otraEsp} onChange={e => { const n=[...consumoSustancias]; n[i]={...n[i],otraEsp:toUpperNoAccent(e.target.value)}; setConsumoSustancias(n); }} />
                                    )}
                                </td>
                                <td className="fe-td-center"><input type="radio" checked={row.consume === true}  onChange={() => { const n=[...consumoSustancias]; n[i]={...n[i],consume:true};  setConsumoSustancias(n); }} /></td>
                                <td className="fe-td-center"><input type="radio" checked={row.consume === false} onChange={() => { const n=[...consumoSustancias]; n[i]={...n[i],consume:false}; setConsumoSustancias(n); }} /></td>
                                <td><input value={row.desde}              disabled={!row.consume} onChange={e => { const n=[...consumoSustancias]; n[i]={...n[i],desde:toUpperNoAccent(e.target.value)};              setConsumoSustancias(n); }} /></td>
                                <td><input value={row.periodicidad}       disabled={!row.consume} onChange={e => { const n=[...consumoSustancias]; n[i]={...n[i],periodicidad:toUpperNoAccent(e.target.value)};       setConsumoSustancias(n); }} /></td>
                                <td><input value={row.cantidad}           disabled={!row.consume} onChange={e => { const n=[...consumoSustancias]; n[i]={...n[i],cantidad:toUpperNoAccent(e.target.value)};           setConsumoSustancias(n); }} /></td>
                                <td><input value={row.fechaUltimoConsumo} disabled={!row.consume} onChange={e => { const n=[...consumoSustancias]; n[i]={...n[i],fechaUltimoConsumo:toUpperNoAccent(e.target.value)}; setConsumoSustancias(n); }} /></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {seccionTitulo('PREGUNTAS GENERALES')}
            {[
                { key: 'tratamientoAdicciones', esp: 'tratamientoAdiccionesEsp', label: '¿Se encuentra en un tratamiento de adicciones?' },
                { key: 'familiaresExterior',    esp: 'familiaresExteriorEsp',    label: '¿Tiene familiares fuera del estado o del país?' },
            ].map(({ key, esp, label }) => (
                <div key={key} className="fe-pregunta-bloque">
                    <div className="fe-radio-grupo">
                        <label>{label}</label>
                        <div className="fe-radio-opciones">
                            <label><input type="radio" checked={form[key] === true}  onChange={() => set(key, true)}  /> Sí</label>
                            <label><input type="radio" checked={form[key] === false} onChange={() => set(key, false)} /> No</label>
                        </div>
                    </div>
                    {form[key] && (
                        <input
                            className="fe-input-full fe-esp-input"
                            placeholder="Especificar..."
                            value={form[esp] || ''}
                            onChange={e => set(esp, e.target.value)}
                        />
                    )}
                </div>
            ))}

            {seccionTitulo('DEFENSOR')}
            <div className="fe-pregunta-bloque">
                <div className="fe-radio-grupo">
                    <label>¿Cuenta con defensor?</label>
                    <div className="fe-radio-opciones">
                        <label><input type="radio" checked={form.cuentaConDefensor === true}  onChange={() => set('cuentaConDefensor', true)}  /> Sí</label>
                        <label><input type="radio" checked={form.cuentaConDefensor === false} onChange={() => set('cuentaConDefensor', false)} /> No</label>
                    </div>
                </div>
                {form.cuentaConDefensor && (
                    <>
                        <div className="fe-grid-2" style={{ marginTop: 10 }}>
                            {campo('Nombre del abogado', <input maxLength={200} value={form.defensorNombre} onChange={e => set('defensorNombre', toUpperNoAccent(e.target.value))} />)}
                            {campo('Teléfono', <input maxLength={30} value={form.defensorTelefono} onChange={e => set('defensorTelefono', e.target.value)} />)}
                        </div>
                        {campo('Correo electrónico', <input type="email" maxLength={200} value={form.defensorCorreo} onChange={e => set('defensorCorreo', e.target.value)} />)}
                    </>
                )}
            </div>

            {seccionTitulo('SELECCIONE EL TIPO DE SEGUIMIENTO')}
            <p className="fe-subtitulo">Según lo dictaminado por el juez, seleccione el proceso de seguimiento:</p>
            <div id="fe-tipoSeguimiento" className={`fe-tipo-seguimiento${errores.tipoSeguimiento ? ' fe-tipo-seguimiento-error' : ''}`}>
                <div className={`fe-tipo-card ${form.tipoSeguimiento === 'MC' ? 'fe-tipo-selected' : ''}`} onClick={() => { set('tipoSeguimiento', 'MC'); setErrores(p => ({...p, tipoSeguimiento: false})); }}>
                    <h4>M.C.</h4>
                    <p className="fe-tipo-label">MEDIDA CAUTELAR</p>
                    <p className="fe-tipo-desc">Proceso de seguimiento con medidas cautelares establecidas por el juez.</p>
                </div>
                <div className={`fe-tipo-card ${form.tipoSeguimiento === 'SCP' ? 'fe-tipo-selected' : ''}`} onClick={() => { set('tipoSeguimiento', 'SCP'); setErrores(p => ({...p, tipoSeguimiento: false})); }}>
                    <h4>S.C.P.</h4>
                    <p className="fe-tipo-label">SUSPENSIÓN CONDICIONAL DEL PROCESO</p>
                    <p className="fe-tipo-desc">Proceso alternativo donde se suspende el procedimiento de manera condicional.</p>
                </div>
            </div>
            {errores.tipoSeguimiento && <span className="fe-campo-error-msg">Debes seleccionar un tipo de seguimiento</span>}

            <div className="fe-botones">
                <button className="fe-btn-cancelar" onClick={onCancelar}>← Cancelar y Volver</button>
                <button className="fe-btn-guardar" onClick={() => { if (impDuplicado && !impSelId) { setError('Este imputado ya está registrado. Selecciónalo desde el buscador.'); document.querySelector('.fev-aviso-sin-entrevista')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
                    const nuevosErrores = validarFormulario();
                    setErrores(nuevosErrores);
                    const primerError = Object.keys(nuevosErrores).find(k => nuevosErrores[k]);
                    if (primerError) {
                        setError(MENSAJES_ERROR[primerError] || 'Por favor corrige los campos marcados en rojo.');
                        const el = document.getElementById(`fe-${primerError}`);
                        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        return;
                    }
                    setShowConfirmTipo(true);
                }} disabled={loading}>
                    {loading ? 'Guardando...' : 'Guardar Entrevista'}
                </button>
            </div>

            {/* Modal de confirmación de tipo de seguimiento */}
            {showConfirmTipo && (
                <div className="fe-modal-overlay">
                    <div className="fe-modal-confirm">
                        <div className="fe-modal-icon">
                            <i className="bi bi-exclamation-triangle-fill"></i>
                        </div>
                        <h3 className="fe-modal-titulo">Confirmar tipo de seguimiento</h3>
                        <p className="fe-modal-desc">
                            Estás a punto de guardar la entrevista con el tipo:
                        </p>
                        <div className={`fe-modal-tipo-badge ${form.tipoSeguimiento === 'MC' ? 'fe-modal-badge-mc' : 'fe-modal-badge-scp'}`}>
                            {form.tipoSeguimiento === 'MC' ? '⚖️ Medida Cautelar (M.C.)' : '📋 Suspensión Condicional del Proceso (S.C.P.)'}
                        </div>
                        <p className="fe-modal-advertencia">
                            <i className="bi bi-lock-fill"></i>
                            Una vez guardado, el tipo de seguimiento <strong>no podrá ser modificado</strong> excepto por el administrador del sistema.
                        </p>
                        <div className="fe-modal-acciones">
                            <button className="fe-modal-btn-cancelar" onClick={() => setShowConfirmTipo(false)}>
                                <i className="bi bi-arrow-left"></i> Revisar
                            </button>
                            <button className="fe-modal-btn-confirmar" onClick={() => { setShowConfirmTipo(false); handleGuardar(); }} disabled={loading}>
                                <i className="bi bi-check-lg"></i> Sí, guardar
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default FormularioEntrevista;