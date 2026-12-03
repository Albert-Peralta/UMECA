import { useState, useEffect, useRef } from 'react';
import { toUpperNoAccent } from '../utils/text';
import { getImputados, getImputadoById, actualizarImputado, actualizarFotoImputado, registrarFallecimiento, registrarCierreCarpeta, revertirCierreCarpeta, revertirFallecimientoImputado, eliminarImputado, cambiarUbicacionExpediente, getUsuariosActivos, confirmarExpediente } from '../api/imputadosApi';
import { getSeguimientosPorImputado } from '../api/seguimientosApi';
import { cambiarCumplimiento } from '../api/medidasApi';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import SeguimientosPanel from '../components/SeguimientosPanel';
import './Historico.css';
import './Imputados.css';
import { ESTATUS_CIERRE_LABEL } from '../constants/estatusCierre';
import { puedeCrear as _puedeCrear, puedeEditar as _puedeEditar } from '../utils/permisos';

const ITEMS_POR_PAGINA = 50;

// Estatus que solo finalizan la medida activa sin cerrar la carpeta completa
// Estatus que solo finalizan la medida activa sin cerrar la carpeta completa
// MC: Auto no vinculación, Arraigo, Cambio MC→SCP
// SCP: Nueva condena
const ESTATUS_SOLO_MEDIDA = new Set([
    'CAMBIO_MEDIDA_SCP',
    'LEVANTAMIENTO_MEDIDA',
    'PRISION_PREVENTIVA',
    'ACUERDO_REPARATORIO',
    'NO_VINCULACION',
    'SENTENCIA_ABSOLUTORIA',
    'CUMPLIMIENTO_TOTAL_CONDICIONES',
    'REVOCACION_SCP_INCUMPLIMIENTO',
]);

const estatusEntrevistaConfig = {
    PENDIENTE:   { label: 'Pendiente',   clase: 'estatus-pendiente' },
    EN_REVISION: { label: 'En Revisión', clase: 'estatus-proceso' },
    COMPLETADO:  { label: 'Completado',  clase: 'estatus-atendido' },
};

const estatusEvalConfig = {
    PENDIENTE:  { label: 'Pendiente',  clase: 'estatus-pendiente' },
    TRABAJANDO: { label: 'En Proceso', clase: 'estatus-proceso' },
    FINALIZADO: { label: 'Finalizado', clase: 'estatus-atendido' },
};

const resultadoConfig = {
    FLEXIBLE:        { label: 'Bajo Riesgo',  clase: 'riesgo-bajo' },
    ESTRICTO:        { label: 'Medio Riesgo', clase: 'riesgo-medio' },
    DIFICIL_CUMPLIR: { label: 'Alto Riesgo',  clase: 'riesgo-alto' },
};

const FALLECIMIENTO_INIT = {
    fechaFallecimiento: '', quienAviso: '', parentesco: '',
    comoSeComprobo: '', noActaDefuncion: '', observacionesFallecimiento: ''
};

const CIERRE_INIT = {
    motivoCierreCarpeta: '',
    estatusCumplimientoCierre: '',
    fechaIngresoCierre: '',
    notasCierre: ''
};

const Imputados = ({ onNavigarEntrevista }) => {
    const { user } = useAuth();
    const { showToast } = useToast();
    const puedeEditarFoto    = user?.rol === 'ADMINISTRADOR' || user?.rol === 'SUPERADMIN' || user?.rol === 'SUPERVISION';
    const puedeFallecimiento = !!user;
    const puedeCierreCarpeta = !!user;

    const [datos, setDatos] = useState([]);
    const [busqueda, setBusqueda] = useState('');
    const [tabVista, setTabVista] = useState('activos'); // 'activos' | 'cerrados'
    const [zonaFiltro, setZonaFiltro] = useState('TODAS');
    const [pagina, setPagina] = useState(1);
    const [cargando, setCargando] = useState(true);
    const [cumplimientoFiltro, setCumplimientoFiltro] = useState('TODAS');
    const [tipoMedidaFiltro, setTipoMedidaFiltro] = useState('TODAS');
    const [estadoMedidaFiltro, setEstadoMedidaFiltro] = useState('TODAS');
    const [soloMisExpedientes, setSoloMisExpedientes] = useState(false);

    const [showPerfil, setShowPerfil] = useState(false);
    const [perfil, setPerfil] = useState(null);
    const [cargandoPerfil, setCargandoPerfil] = useState(false);
    const [tabActiva, setTabActiva] = useState('entrevistas');
    const [subiendoFoto, setSubiendoFoto] = useState(false);
    const [fotoMsg, setFotoMsg] = useState(null); // { tipo: 'ok'|'error', texto }
    const [zoomFoto, setZoomFoto] = useState(false);
    const fotoInputRef = useRef(null);

    // Fallecimiento
    const [conteoSeg, setConteoSeg] = useState(0);
    const [showFallecimiento, setShowFallecimiento] = useState(false);
    const [formFall, setFormFall] = useState(FALLECIMIENTO_INIT);
    const [guardandoFall, setGuardandoFall] = useState(false);
    const [fallMsg, setFallMsg] = useState(null);

    // Cumplimiento
    const [showCumplimientoMenu, setShowCumplimientoMenu] = useState(null); // medidaId o null
    const [guardandoCumplimiento, setGuardandoCumplimiento] = useState(false);

    const handleCambiarCumplimiento = async (medidaId, valor) => {
        setGuardandoCumplimiento(true);
        setShowCumplimientoMenu(null);
        try {
            const res = await cambiarCumplimiento(medidaId, valor);
            if (res.data.ok) {
                const [resPerfil] = await Promise.all([
                    getImputadoById(perfil.id),
                    cargarDatos(),
                ]);
                if (resPerfil.data.ok) setPerfil(resPerfil.data.data);
                showToast(`Estatus actualizado: ${valor === 'CUMPLIMIENTO' ? 'Cumplimiento' : valor === 'INCUMPLIMIENTO' ? 'Incumplimiento' : 'Sin estatus'}`);
            }
        } catch { showToast('No se pudo actualizar el estatus', 'error'); }
        finally { setGuardandoCumplimiento(false); }
    };

    // Cierre de carpeta
    const [showCierre, setShowCierre] = useState(false);
    const [formCierre, setFormCierre] = useState(CIERRE_INIT);
    const [guardandoCierre, setGuardandoCierre] = useState(false);
    const [cierreMsg, setCierreMsg] = useState(null);
    const [cierreConfirmando, setCierreConfirmando] = useState(false);
    const [confirmRevertir, setConfirmRevertir] = useState(false);
    const [reviertiendo, setReviertiendo] = useState(false);
    const [confirmRevertirFall, setConfirmRevertirFall] = useState(false);
    const [reviertindoFall, setReviertindoFall] = useState(false);
    const [fallDetalleAbierto, setFallDetalleAbierto] = useState(false);
    const [cierreDetalleAbierto, setCierreDetalleAbierto] = useState(false);

    // Editar datos básicos
    const esAdmin = user?.rol === 'ADMINISTRADOR' || user?.rol === 'SUPERADMIN';
    const [showEditar, setShowEditar] = useState(false);
    const [formEditar, setFormEditar] = useState({ nombre: '', apPaterno: '', apMaterno: '' });
    const [editarConfirmando, setEditarConfirmando] = useState(false);
    const [guardandoEditar, setGuardandoEditar] = useState(false);
    const [editarMsg, setEditarMsg] = useState(null);

    const [showEliminar, setShowEliminar] = useState(false);
    const [eliminandoImp, setEliminandoImp] = useState(false);
    const [eliminarMsg, setEliminarMsg] = useState(null);

    // ── Ubicación física del expediente ──────────────────────────────────────
    const [showUbicacion, setShowUbicacion]       = useState(false);
    const [ubicEstado, setUbicEstado]             = useState('ELABORANDO');
    const [ubicUsuarioId, setUbicUsuarioId]       = useState('');
    const [usuariosActivos, setUsuariosActivos]   = useState([]);
    const [guardandoUbic, setGuardandoUbic]       = useState(false);

    const abrirModalUbicacion = () => {
        setUbicEstado(perfil.ubicacionExpediente || 'ELABORANDO');
        setUbicUsuarioId(perfil.usuarioExpedienteId ? String(perfil.usuarioExpedienteId) : '');
        if (usuariosActivos.length === 0) {
            getUsuariosActivos().then(r => { if (r.data.ok) setUsuariosActivos(r.data.data); });
        }
        setShowUbicacion(true);
    };

    const [confirmandoExp, setConfirmandoExp]   = useState(false);
    const [reportandoNoTengo, setReportandoNoTengo] = useState(false);

    const handleConfirmarExpediente = async () => {
        setConfirmandoExp(true);
        try {
            const res = await confirmarExpediente(perfil.id);
            if (res.data.ok) {
                setPerfil(prev => ({ ...prev, expedienteConfirmado: true, fechaConfirmacionExpediente: new Date().toISOString() }));
                setDatos(prev => prev.map(i => i.id === perfil.id
                    ? { ...i, expedienteConfirmado: true }
                    : i
                ));
                showToast('Recepción del expediente confirmada');
                window.dispatchEvent(new CustomEvent('expediente-confirmado'));
            } else {
                showToast(res.data.message || 'Error al confirmar', 'error');
            }
        } catch {
            showToast('Error al confirmar', 'error');
        } finally {
            setConfirmandoExp(false);
        }
    };

    const handleNoTengoExpediente = async () => {
        setReportandoNoTengo(true);
        try {
            const res = await cambiarUbicacionExpediente(perfil.id, 'ELABORANDO', null);
            if (res.data.ok) {
                setPerfil(prev => ({
                    ...prev,
                    ubicacionExpediente: 'ELABORANDO',
                    usuarioExpedienteId: null,
                    usuarioExpedienteNombre: null,
                    expedienteConfirmado: false,
                }));
                setDatos(prev => prev.map(i => i.id === perfil.id
                    ? { ...i, ubicacionExpediente: 'ELABORANDO', usuarioExpedienteId: null, expedienteConfirmado: false }
                    : i
                ));
                showToast('Reportado — el expediente vuelve a estado Elaborando', 'error');
                window.dispatchEvent(new CustomEvent('expediente-confirmado'));
            } else {
                showToast(res.data.message || 'Error al reportar', 'error');
            }
        } catch {
            showToast('Error al reportar', 'error');
        } finally {
            setReportandoNoTengo(false);
        }
    };

    const handleGuardarUbicacion = async () => {
        setGuardandoUbic(true);
        try {
            const uid = ubicEstado === 'CON_PERSONAL' ? (ubicUsuarioId || null) : null;
            const res = await cambiarUbicacionExpediente(perfil.id, ubicEstado, uid ? Number(uid) : null);
            if (res.data.ok) {
                const d = res.data.data;
                setPerfil(prev => ({
                    ...prev,
                    ubicacionExpediente:      d.ubicacionExpediente,
                    usuarioExpedienteId:      d.usuarioExpedienteId,
                    usuarioExpedienteNombre:  d.usuarioExpedienteNombre,
                    expedienteConfirmado:     false,
                    fechaConfirmacionExpediente: null,
                }));
                setDatos(prev => prev.map(i => i.id === perfil.id
                    ? { ...i, ubicacionExpediente: d.ubicacionExpediente, usuarioExpedienteId: d.usuarioExpedienteId, expedienteConfirmado: false }
                    : i
                ));
                window.dispatchEvent(new CustomEvent('expediente-confirmado'));
                setShowUbicacion(false);
                showToast('Ubicación actualizada correctamente');
            } else {
                showToast(res.data.message || 'Error al actualizar', 'error');
            }
        } catch {
            showToast('Error al actualizar la ubicación', 'error');
        } finally {
            setGuardandoUbic(false);
        }
    };

    const handleGuardarEdicion = async () => {
        if (!formEditar.nombre.trim() || !formEditar.apPaterno.trim()) {
            setEditarMsg({ tipo: 'error', texto: 'Nombre y apellido paterno son requeridos' });
            return;
        }
        setGuardandoEditar(true);
        try {
            const res = await actualizarImputado(perfil.id, {
                nombre: formEditar.nombre.trim(),
                apPaterno: formEditar.apPaterno.trim(),
                apMaterno: formEditar.apMaterno.trim() || null,
                causaPenal: perfil.causaPenal,
                delito: perfil.delito,
                ubicacionFisica: perfil.ubicacionFisica,
            });
            if (res.data.ok) {
                const resPerfil = await getImputadoById(perfil.id);
                if (resPerfil.data.ok) setPerfil(resPerfil.data.data);
                await cargarDatos();
                setShowEditar(false);
                setEditarConfirmando(false);
                showToast('Datos del imputado actualizados correctamente');
            } else {
                setEditarMsg({ tipo: 'error', texto: res.data.message || 'No se pudo actualizar' });
            }
        } catch {
            setEditarMsg({ tipo: 'error', texto: 'Error al conectar con el servidor' });
        } finally {
            setGuardandoEditar(false);
        }
    };

    const handleRevertirFallecimiento = async () => {
        setReviertindoFall(true);
        try {
            const res = await revertirFallecimientoImputado(perfil.id);
            if (res.data.ok) {
                const resPerfil = await getImputadoById(perfil.id);
                if (resPerfil.data.ok) setPerfil(resPerfil.data.data);
                await cargarDatos();
                showToast('Fallecimiento revertido. El imputado volvió a activos.');
            } else {
                showToast(res.data.message || 'No se pudo revertir el fallecimiento', 'error');
            }
        } catch { showToast('Error al revertir el fallecimiento', 'error'); }
        finally { setReviertindoFall(false); setConfirmRevertirFall(false); }
    };

    const handleRevertirCierre = async () => {
        setReviertiendo(true);
        try {
            const res = await revertirCierreCarpeta(perfil.id);
            if (res.data.ok) {
                const resPerfil = await getImputadoById(perfil.id);
                if (resPerfil.data.ok) setPerfil(resPerfil.data.data);
                await cargarDatos();
                showToast('Cierre de carpeta revertido. El imputado volvió a activos.');
            } else {
                showToast(res.data.message || 'No se pudo revertir el cierre', 'error');
            }
        } catch { showToast('Error al revertir el cierre', 'error'); }
        finally { setReviertiendo(false); setConfirmRevertir(false); }
    };

    useEffect(() => { cargarDatos(); }, []);

    // Auto-abrir perfil desde búsqueda global
    useEffect(() => {
        const id = localStorage.getItem('abrirImputadoId');
        if (id) {
            localStorage.removeItem('abrirImputadoId');
            Promise.all([
                getImputadoById(Number(id)),
                getSeguimientosPorImputado(Number(id)).catch(() => ({ data: { data: [] } })),
            ]).then(([res, resSeg]) => {
                if (res.data.ok) { setPerfil(res.data.data); setShowPerfil(true); setFallDetalleAbierto(false); setCierreDetalleAbierto(false); }
                setConteoSeg(resSeg.data?.data?.length ?? 0);
                setTabActiva('entrevistas');
            }).catch(() => {});
        }
    }, []);

    // Auto-reabrir drawer si volvemos desde un detalle externo
    useEffect(() => {
        const id = localStorage.getItem('abrirExpedienteId');
        if (id) {
            localStorage.removeItem('abrirExpedienteId');
            const tab = localStorage.getItem('abrirExpedienteTab') || 'entrevistas';
            localStorage.removeItem('abrirExpedienteTab');
            cargarDatos().then ? null : null; // asegurar datos cargados
            Promise.all([
                getImputadoById(Number(id)),
                getSeguimientosPorImputado(Number(id)).catch(() => ({ data: { data: [] } })),
            ]).then(([res, resSeg]) => {
                if (res.data.ok) { setPerfil(res.data.data); setShowPerfil(true); setFallDetalleAbierto(false); setCierreDetalleAbierto(false); }
                setConteoSeg(resSeg.data?.data?.length ?? 0);
                setTabActiva(tab);
            }).catch(err => console.warn("Error al cargar datos:", err));
        }
    }, []);

    useEffect(() => {
        document.body.style.overflow = showPerfil ? 'hidden' : 'unset';
        return () => { document.body.style.overflow = 'unset'; };
    }, [showPerfil]);

    const cargarDatos = async () => {
        setCargando(true);
        try {
            const res = await getImputados();
            if (res.data.ok) setDatos(res.data.data);
        } catch (err) {
            showToast('Error al cargar imputados. Verifica la conexión.', 'error');
        } finally {
            setCargando(false);
        }
    };

    const filtrados = datos
        .filter(i => {
            if (tabVista === 'activos'  && i.carpetaCerrada) return false;
            if (tabVista === 'cerrados' && !i.carpetaCerrada) return false;
            if (zonaFiltro !== 'TODAS' && i.zona !== zonaFiltro) return false;
            if (cumplimientoFiltro === 'CUMPLIMIENTO'   && i.cumplimientoMedidaActiva !== 'CUMPLIMIENTO')   return false;
            if (cumplimientoFiltro === 'INCUMPLIMIENTO' && i.cumplimientoMedidaActiva !== 'INCUMPLIMIENTO') return false;
            if (cumplimientoFiltro === 'SIN_ESTATUS'    && i.cumplimientoMedidaActiva) return false;
            if (tipoMedidaFiltro === 'MC'  && i.tipoMedidaActiva !== 'MEDIDA_CAUTELAR')        return false;
            if (tipoMedidaFiltro === 'SCP' && i.tipoMedidaActiva !== 'SUSPENSION_CONDICIONAL') return false;
            if (estadoMedidaFiltro !== 'TODAS' && (i.estadoMedidaActiva ?? null) !== estadoMedidaFiltro) return false;
            if (soloMisExpedientes && i.usuarioExpedienteId !== user?.id) return false;
            if (!busqueda.trim()) return true;
            const q = busqueda.toLowerCase();
            return (
                (i.nombreCompleto?.toLowerCase().includes(q)) ||
                (i.causaPenal?.toLowerCase().includes(q)) ||
                (i.delito?.toLowerCase().includes(q))
            );
        })
        .sort((a, b) => {
            if (tabVista === 'cerrados') {
                return (b.numeroCierreCarpeta || b.fechaFallecimiento || '').localeCompare(a.numeroCierreCarpeta || a.fechaFallecimiento || '');
            }
            return 0;
        });

    const totalPaginas = Math.max(1, Math.ceil(filtrados.length / ITEMS_POR_PAGINA));
    const inicio = (pagina - 1) * ITEMS_POR_PAGINA;
    const paginados = filtrados.slice(inicio, inicio + ITEMS_POR_PAGINA);

    const handleVerPerfil = async (item) => {
        setShowPerfil(true);
        setCargandoPerfil(true);
        setTabActiva('entrevistas');
        setConteoSeg(0);
        try {
            const [resPerfil, resSeg] = await Promise.all([
                getImputadoById(item.id),
                getSeguimientosPorImputado(item.id).catch(() => ({ data: { data: [] } })),
            ]);
            if (resPerfil.data.ok) setPerfil(resPerfil.data.data);
            setConteoSeg(resSeg.data?.data?.length ?? 0);
        } catch (err) {
            showToast('Error al cargar el perfil del imputado.', 'error');
        } finally {
            setCargandoPerfil(false);
        }
    };

    const handleFotoChange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        if (file.size > 3 * 1024 * 1024) {
            setFotoMsg({ tipo: 'error', texto: 'La imagen no debe superar 3 MB' });
            setTimeout(() => setFotoMsg(null), 4000);
            return;
        }
        const reader = new FileReader();
        reader.onload = async (ev) => {
            const base64 = ev.target.result;
            setSubiendoFoto(true);
            setFotoMsg(null);
            try {
                const res = await actualizarFotoImputado(perfil.id, base64);
                if (res.data.ok) {
                    setPerfil(p => ({ ...p, foto: base64 }));
                    setDatos(prev => prev.map(d => d.id === perfil.id ? { ...d, foto: base64 } : d));
                    setFotoMsg({ tipo: 'ok', texto: 'Foto actualizada correctamente' });
                } else {
                    setFotoMsg({ tipo: 'error', texto: res.data.message || 'Error al guardar la foto' });
                }
            } catch {
                setFotoMsg({ tipo: 'error', texto: 'No se pudo conectar con el servidor' });
            } finally {
                setSubiendoFoto(false);
                setTimeout(() => setFotoMsg(null), 4000);
            }
        };
        reader.readAsDataURL(file);
    };

    const inicialesFoto = (p) => {
        if (!p) return '?';
        return ((p.nombre?.[0] ?? '') + (p.apPaterno?.[0] ?? '')).toUpperCase();
    };

    const handleGuardarFallecimiento = async () => {
        if (!formFall.fechaFallecimiento) {
            setFallMsg({ tipo: 'error', texto: 'La fecha de fallecimiento es requerida' });
            return;
        }
        setGuardandoFall(true);
        setFallMsg(null);
        try {
            const res = await registrarFallecimiento(perfil.id, {
                fechaFallecimiento:        formFall.fechaFallecimiento,
                quienAviso:                formFall.quienAviso || null,
                parentescoInformante:      formFall.parentesco || null,
                comoSeComprobo:            formFall.comoSeComprobo || null,
                noActaDefuncion:           formFall.noActaDefuncion || null,
                observacionesFallecimiento:formFall.observacionesFallecimiento || null,
            });
            if (res.data.ok) {
                setShowFallecimiento(false);
                setFormFall(FALLECIMIENTO_INIT);
                setShowPerfil(false);
                setPerfil(null);
                cargarDatos();
                showToast('Fallecimiento registrado correctamente');
            } else {
                setFallMsg({ tipo: 'error', texto: res.data.message || 'No se pudo registrar el fallecimiento' });
            }
        } catch {
            setFallMsg({ tipo: 'error', texto: 'No se pudo conectar con el servidor' });
        } finally {
            setGuardandoFall(false);
        }
    };

    const handleGuardarCierre = async () => {
        if (!formCierre.motivoCierreCarpeta.trim()) {
            setCierreMsg({ tipo: 'error', texto: 'El motivo del cierre es requerido' });
            return;
        }
        if (!formCierre.estatusCumplimientoCierre) {
            setCierreMsg({ tipo: 'error', texto: 'Selecciona el estatus de cumplimiento al cierre' });
            return;
        }
        setGuardandoCierre(true);
        setCierreMsg(null);
        try {
            const res = await registrarCierreCarpeta(perfil.id, {
                motivoCierreCarpeta:       formCierre.motivoCierreCarpeta,
                estatusCumplimientoCierre: formCierre.estatusCumplimientoCierre,
                fechaIngresoCierre:        formCierre.fechaIngresoCierre || null,
                notasCierre:               formCierre.notasCierre || null,
            });
            if (res.data.ok) {
                setShowCierre(false);
                setFormCierre(CIERRE_INIT);
                setShowPerfil(false);
                setPerfil(null);
                cargarDatos();
                showToast(res.data.message || 'Cierre registrado correctamente');
            } else {
                setCierreMsg({ tipo: 'error', texto: res.data.message || 'No se pudo registrar el cierre' });
            }
        } catch {
            setCierreMsg({ tipo: 'error', texto: 'No se pudo conectar con el servidor' });
        } finally {
            setGuardandoCierre(false);
        }
    };

    const handleExportarPDF = () => {
        if (!perfil) return;

        const fmtFecha = (f) => f ? new Date(f + 'T00:00:00').toLocaleDateString('es-MX', { day: '2-digit', month: 'long', year: 'numeric' }) : '—';
        const riesgoLabel = { FLEXIBLE: 'Bajo Riesgo', ESTRICTO: 'Medio Riesgo', DIFICIL_CUMPLIR: 'Alto Riesgo' };
        const estatusEntLabel = { PENDIENTE: 'Pendiente', EN_REVISION: 'En Revisión', COMPLETADO: 'Completado' };
        const estatusEvalLabel = { PENDIENTE: 'Pendiente', TRABAJANDO: 'En Proceso', FINALIZADO: 'Finalizado' };
        const estadoMedidaLabel = { ACTIVO: 'Activo', SUSPENDIDO: 'Suspendido', FINALIZADO: 'Finalizado', SUSTRAIDO: 'Sustraído', PRISION_PREVENTIVA: 'Prisión Preventiva' };

        const filaEntrevistas = (perfil.entrevistas || []).map(e => `
            <tr><td>${e.folio}</td><td>${e.fechaRegistro ?? '—'}</td><td>${e.tipoSeguimiento ?? '—'}</td>
            <td>${e.registradoPor ?? '—'}</td><td>${estatusEntLabel[e.estado] ?? e.estado}</td></tr>`).join('') || '<tr><td colspan="5" style="text-align:center;color:#aaa">Sin entrevistas</td></tr>';

        const filaEvaluaciones = (perfil.evaluaciones || []).map(e => `
            <tr><td>${e.fechaSolicitud ?? '—'}</td><td>${e.evaluador ?? '—'}</td>
            <td>${riesgoLabel[e.resultado] ?? '—'}</td><td>${estatusEvalLabel[e.estatus] ?? e.estatus}</td></tr>`).join('') || '<tr><td colspan="4" style="text-align:center;color:#aaa">Sin evaluaciones</td></tr>';

        const filaMedidas = (perfil.medidas || []).map(m => `
            <tr><td>${m.tipo === 'MEDIDA_CAUTELAR' ? 'Medida Cautelar (MC)' : 'Suspensión Condicional (SCP)'}</td>
            <td>${estadoMedidaLabel[m.estado] ?? m.estado}</td><td>${m.fechaRecepcion ?? '—'}</td><td>${m.fechaTermino ?? '—'}</td></tr>`).join('') || '<tr><td colspan="4" style="text-align:center;color:#aaa">Sin medidas</td></tr>';

        const html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
        <title>Expediente — ${perfil.nombreCompleto}</title>
        <style>
            * { margin:0; padding:0; box-sizing:border-box; }
            body { font-family: Arial, sans-serif; font-size: 12px; color: #111; padding: 32px; }
            .header { display:flex; align-items:center; gap:20px; border-bottom:3px solid #1a3a5c; padding-bottom:16px; margin-bottom:20px; }
            .avatar { width:72px; height:72px; border-radius:50%; background:#1a3a5c; color:#fff; font-size:24px; font-weight:800; display:flex; align-items:center; justify-content:center; flex-shrink:0; overflow:hidden; }
            .avatar img { width:100%; height:100%; object-fit:cover; }
            .header-info h1 { font-size:20px; color:#0f172a; }
            .header-info .sub { font-size:11px; color:#6b7280; margin-top:3px; }
            .badge { display:inline-block; padding:2px 10px; border-radius:10px; font-size:10px; font-weight:700; margin-right:6px; }
            .badge-causa { background:#e0e7ff; color:#3730a3; }
            .badge-riesgo { background:#fef3c7; color:#92400e; }
            .grid { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:20px; }
            .card { border:1px solid #e5e7eb; border-radius:8px; padding:10px 14px; }
            .card .lbl { font-size:9px; text-transform:uppercase; letter-spacing:.5px; color:#9ca3af; font-weight:700; }
            .card .val { font-size:12px; font-weight:600; color:#111; margin-top:2px; }
            .section-title { font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:.5px; color:#1a3a5c; border-bottom:2px solid #e5e7eb; padding-bottom:5px; margin:18px 0 10px; }
            table { width:100%; border-collapse:collapse; }
            th { background:#f1f5f9; font-size:9px; text-transform:uppercase; letter-spacing:.4px; color:#64748b; padding:7px 10px; text-align:left; border-bottom:2px solid #e2e8f0; }
            td { padding:7px 10px; border-bottom:1px solid #f1f5f9; font-size:11px; color:#374151; }
            .footer { margin-top:24px; border-top:1px solid #e5e7eb; padding-top:10px; font-size:10px; color:#9ca3af; display:flex; justify-content:space-between; }
            @media print { body { padding:20px; } }
        </style></head><body>
        <div class="header">
            <div class="avatar">${perfil.foto ? `<img src="${perfil.foto}" />` : ((perfil.nombre?.[0] ?? '') + (perfil.apPaterno?.[0] ?? '')).toUpperCase()}</div>
            <div class="header-info">
                <h1>${perfil.nombreCompleto}</h1>
                <div class="sub" style="margin-top:6px">
                    <span class="badge badge-causa">${perfil.causaPenal}</span>
                    ${perfil.evaluaciones?.find(e=>e.resultado) ? `<span class="badge badge-riesgo">${riesgoLabel[perfil.evaluaciones.find(e=>e.resultado).resultado]}</span>` : ''}
                    ${perfil.fallecido ? '<span class="badge" style="background:#fee2e2;color:#b91c1c">Fallecido</span>' : ''}
                </div>
                <div class="sub">${perfil.delito ?? ''}</div>
            </div>
        </div>
        <div class="grid">
            <div class="card"><div class="lbl">Ubicación física</div><div class="val">${perfil.ubicacionFisica ?? '—'}</div></div>
            <div class="card"><div class="lbl">Teléfono / Celular</div><div class="val">${perfil.celular || '—'}</div></div>
            <div class="card"><div class="lbl">Fecha de registro</div><div class="val">${perfil.createdAt ? new Date(perfil.createdAt).toLocaleDateString('es-MX',{day:'2-digit',month:'long',year:'numeric'}) : '—'}</div></div>
            <div class="card"><div class="lbl">${perfil.fallecido ? 'Fecha de fallecimiento' : 'Última actividad'}</div><div class="val">${perfil.fallecido ? fmtFecha(perfil.fechaFallecimiento) : ([...(perfil.entrevistas||[]).map(e=>e.fechaRegistro), ...(perfil.evaluaciones||[]).map(e=>e.fechaSolicitud)].filter(Boolean).sort().reverse()[0] ? fmtFecha([...(perfil.entrevistas||[]).map(e=>e.fechaRegistro),...(perfil.evaluaciones||[]).map(e=>e.fechaSolicitud)].filter(Boolean).sort().reverse()[0]) : 'Sin actividad')}</div></div>
        </div>
        <div class="section-title">Entrevistas de Encuadre (${perfil.entrevistas?.length ?? 0})</div>
        <table><thead><tr><th>Folio</th><th>Fecha</th><th>Tipo</th><th>Registrado por</th><th>Estado</th></tr></thead><tbody>${filaEntrevistas}</tbody></table>
        <div class="section-title">Evaluaciones de Riesgo (${perfil.evaluaciones?.length ?? 0})</div>
        <table><thead><tr><th>Fecha solicitud</th><th>Evaluador</th><th>Resultado</th><th>Estatus</th></tr></thead><tbody>${filaEvaluaciones}</tbody></table>
        <div class="section-title">Medidas Cautelares / SCP (${perfil.medidas?.length ?? 0})</div>
        <table><thead><tr><th>Tipo</th><th>Estado</th><th>Fecha recepción</th><th>Fecha término</th></tr></thead><tbody>${filaMedidas}</tbody></table>
        <div class="footer">
            <span>UMECA — Dirección de la Unidad de Medidas Cautelares</span>
            <span>Generado: ${new Date().toLocaleDateString('es-MX',{day:'2-digit',month:'long',year:'numeric'})}</span>
        </div>
        </body></html>`;

        const win = window.open('', '_blank');
        if (!win) {
            showToast('El navegador bloqueó la ventana emergente. Permite ventanas emergentes para este sitio e inténtalo de nuevo.', 'error');
            return;
        }
        win.document.write(html);
        win.document.close();
    };

    const totalActivos  = datos.filter(i => !i.carpetaCerrada).length;
    const totalCerrados = datos.filter(i =>  i.carpetaCerrada).length;

    return (
        <div className="historico-wrapper">

            {/* ── Tabs ── */}
            <div className="imp-tabs">
                <button
                    className={`imp-tab${tabVista === 'activos' ? ' imp-tab-activa' : ''}`}
                    onClick={() => { setTabVista('activos'); setPagina(1); setBusqueda(''); setCumplimientoFiltro('TODAS'); setTipoMedidaFiltro('TODAS'); setEstadoMedidaFiltro('TODAS'); setZonaFiltro('TODAS'); setSoloMisExpedientes(false); }}
                >
                    <i className="bi bi-person-check"></i> Activos
                    <span className="imp-tab-count">{totalActivos}</span>
                </button>
                <button
                    className={`imp-tab${tabVista === 'cerrados' ? ' imp-tab-activa imp-tab-cerrada' : ''}`}
                    onClick={() => { setTabVista('cerrados'); setPagina(1); setBusqueda(''); setCumplimientoFiltro('TODAS'); setTipoMedidaFiltro('TODAS'); setEstadoMedidaFiltro('TODAS'); setZonaFiltro('TODAS'); setSoloMisExpedientes(false); }}
                >
                    <i className="bi bi-folder-x"></i> Cierre de Carpeta
                    <span className="imp-tab-count">{totalCerrados}</span>
                </button>
            </div>

            <div className="historico-toolbar">
                <span className="historico-count">
                    Mostrando <b>{filtrados.length > 0 ? inicio + 1 : 0}</b> a{' '}
                    <b>{Math.min(inicio + ITEMS_POR_PAGINA, filtrados.length)}</b> de{' '}
                    <b>{filtrados.length}</b> registros
                </span>
                <div className="historico-paginacion">
                    <button onClick={() => setPagina(p => Math.max(p - 1, 1))} disabled={pagina === 1}>
                        <i className="bi bi-chevron-left"></i>
                    </button>
                    <span>{pagina} / {totalPaginas}</span>
                    <button onClick={() => setPagina(p => Math.min(p + 1, totalPaginas))} disabled={pagina === totalPaginas}>
                        <i className="bi bi-chevron-right"></i>
                    </button>
                </div>
            </div>

            <div className="imp-toolbar">
                <div className="historico-search imp-search-grow">
                    <i className="bi bi-search"></i>
                    <input
                        type="text"
                        placeholder="Buscar por nombre, causa penal o delito..."
                        value={busqueda}
                        onChange={e => { setBusqueda(e.target.value); setPagina(1); }}
                    />
                    {busqueda && <button onClick={() => { setBusqueda(''); setPagina(1); }} style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: '#e5e7eb', border: 'none', cursor: 'pointer', color: '#6b7280', fontSize: 11, lineHeight: 1, padding: 0, width: 18, height: 18, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }} title="Limpiar búsqueda"><i className="bi bi-x-lg" /></button>}
                </div>
                <button className="btn-refresh" onClick={cargarDatos} title="Actualizar lista">
                    <i className="bi bi-arrow-clockwise"></i>
                </button>
                <div className="imp-selects-group">
                <div className={`imp-select-wrap ${zonaFiltro !== 'TODAS' ? 'imp-select-wrap--activo' : ''}`}
                     style={zonaFiltro !== 'TODAS' ? { '--pill-color': '#1a3a5c' } : {}}>
                    <i className="bi bi-geo-alt-fill imp-select-icon"></i>
                    <select className="imp-select-filtro" value={zonaFiltro}
                            onChange={e => { setZonaFiltro(e.target.value); setPagina(1); }}>
                        <option value="TODAS">Zona</option>
                        <option value="XOCHITEPEC">Xochitepec</option>
                        <option value="CUAUTLA">Cuautla</option>
                        <option value="JOJUTLA">Jojutla</option>
                    </select>
                    <i className="bi bi-chevron-down imp-select-chevron"></i>
                </div>
                <div className={`imp-select-wrap ${estadoMedidaFiltro !== 'TODAS' ? 'imp-select-wrap--activo' : ''}`}
                     style={estadoMedidaFiltro === 'ACTIVO' ? { '--pill-color': '#16a34a' } :
                            estadoMedidaFiltro === 'FINALIZADO' ? { '--pill-color': '#6b7280' } :
                            estadoMedidaFiltro === 'SUSTRAIDO' ? { '--pill-color': '#ea580c' } :
                            estadoMedidaFiltro === 'PRISION_PREVENTIVA' ? { '--pill-color': '#7c3aed' } : {}}>
                    <i className="bi bi-shield-fill imp-select-icon"></i>
                    <select className="imp-select-filtro" value={estadoMedidaFiltro}
                            onChange={e => { setEstadoMedidaFiltro(e.target.value); setPagina(1); }}>
                        <option value="TODAS">Estado medida</option>
                        <option value="ACTIVO">Activo</option>
                        <option value="FINALIZADO">Finalizado</option>
                        <option value="SUSTRAIDO">Sustraído</option>
                        <option value="PRISION_PREVENTIVA">Prisión Preventiva</option>
                    </select>
                    <i className="bi bi-chevron-down imp-select-chevron"></i>
                </div>
                <div className={`imp-select-wrap ${cumplimientoFiltro !== 'TODAS' ? 'imp-select-wrap--activo' : ''}`}
                     style={cumplimientoFiltro === 'CUMPLIMIENTO' ? { '--pill-color': '#16a34a' } :
                            cumplimientoFiltro === 'INCUMPLIMIENTO' ? { '--pill-color': '#dc2626' } :
                            cumplimientoFiltro === 'SIN_ESTATUS' ? { '--pill-color': '#6b7280' } : {}}>
                    <i className="bi bi-funnel-fill imp-select-icon"></i>
                    <select
                        className="imp-select-filtro"
                        value={cumplimientoFiltro}
                        onChange={e => { setCumplimientoFiltro(e.target.value); setPagina(1); }}
                    >
                        <option value="TODAS">Estatus medida</option>
                        <option value="CUMPLIMIENTO">Cumplimiento</option>
                        <option value="INCUMPLIMIENTO">Incumplimiento</option>
                        <option value="SIN_ESTATUS">Sin estatus</option>
                    </select>
                    <i className="bi bi-chevron-down imp-select-chevron"></i>
                </div>
                <div className={`imp-select-wrap ${tipoMedidaFiltro !== 'TODAS' ? 'imp-select-wrap--activo' : ''}`}>
                    <i className="bi bi-card-checklist imp-select-icon"></i>
                    <select
                        className="imp-select-filtro"
                        value={tipoMedidaFiltro}
                        onChange={e => { setTipoMedidaFiltro(e.target.value); setPagina(1); }}
                    >
                        <option value="TODAS">MC y SCP</option>
                        <option value="MC">Medida Cautelar</option>
                        <option value="SCP">Susp. Condicional</option>
                    </select>
                    <i className="bi bi-chevron-down imp-select-chevron"></i>
                </div>
                <button
                    className={`imp-btn-mis-exp${soloMisExpedientes ? ' imp-btn-mis-exp--activo' : ''}`}
                    onClick={() => { setSoloMisExpedientes(v => !v); setPagina(1); }}
                    title="Mostrar solo los expedientes asignados a mí"
                >
                    <i className="bi bi-folder-fill" />
                    Mis expedientes
                </button>
                </div>
            </div>

            {/* Leyenda de medidas */}
            <div className="imp-leyenda">
                <span className="imp-leyenda-titulo">Estado de medida:</span>
                <span className="imp-leyenda-item"><span className="medida-estado-dot medida-estado-activo"></span> Activo</span>
                <span className="imp-leyenda-item"><span className="medida-estado-dot medida-estado-finalizado"></span> Finalizado</span>
                <span className="imp-leyenda-item"><span className="medida-estado-dot medida-estado-sustraido"></span> Sustraído</span>
                <span className="imp-leyenda-item"><span className="medida-estado-dot medida-estado-prision"></span> Prisión Preventiva</span>
                <span className="imp-leyenda-sep">|</span>
                <span className="imp-leyenda-titulo">Cumplimiento:</span>
                <span className="imp-leyenda-item"><span className="cumpl-icon-leyenda cumpl-icon-ok"><i className="bi bi-check-lg" /></span> Cumplimiento</span>
                <span className="imp-leyenda-item"><span className="cumpl-icon-leyenda cumpl-icon-no"><i className="bi bi-x-lg" /></span> Incumplimiento</span>
                <span className="imp-leyenda-item"><span style={{ color: '#6b7280', fontSize: 13, fontWeight: 700 }}>—</span> Sin estatus</span>
            </div>

            <div className="historico-tabla-wrapper">
                <table className="historico-tabla imp-tabla-fixed">
                    <colgroup>
                        <col style={{ width: '42px' }} />
                        <col style={{ width: '200px' }} />
                        <col style={{ width: '110px' }} />
                        <col style={{ width: '140px' }} />
                        <col style={{ width: '110px' }} />
                        {tabVista === 'cerrados' && <col style={{ width: '140px' }} />}
                        <col style={{ width: '95px' }} />
                        <col style={{ width: '100px' }} />
                        <col style={{ width: '90px' }} />
                        <col style={{ width: '90px' }} />
                    </colgroup>
                    <thead>
                        <tr>
                            <th>NO.</th>
                            <th>NOMBRE</th>
                            <th>CAUSA PENAL</th>
                            <th>DELITO</th>
                            <th>FECHA REGISTRO</th>
                            {tabVista === 'cerrados' && <th>TIPO / NO. CIERRE</th>}
                            <th style={{ textAlign: 'center' }}>ENTREVISTAS</th>
                            <th style={{ textAlign: 'center', paddingRight: 20 }}>EVALUACIONES</th>
                            <th style={{ textAlign: 'center', paddingLeft: 20 }}>MEDIDA</th>
                            <th style={{ textAlign: 'center', width: 80 }}>EXPEDIENTE</th>
                        </tr>
                    </thead>
                    <tbody>
                        {cargando ? (
                            <tr><td colSpan={tabVista === 'cerrados' ? 10 : 9} className="tabla-vacia">Cargando...</td></tr>
                        ) : paginados.length === 0 ? (
                            <tr><td colSpan={tabVista === 'cerrados' ? 10 : 9} className="tabla-vacia">No hay registros</td></tr>
                        ) : (
                            paginados.map((item, index) => {
                                const esMiExpedientePendiente = item.ubicacionExpediente === 'CON_PERSONAL'
                                    && item.usuarioExpedienteId === user?.id
                                    && !item.expedienteConfirmado;
                                const esMiExpedienteConfirmado = item.ubicacionExpediente === 'CON_PERSONAL'
                                    && item.usuarioExpedienteId === user?.id
                                    && item.expedienteConfirmado;
                                return (
                                <tr key={item.id} className={esMiExpedientePendiente ? 'imp-fila-pendiente' : esMiExpedienteConfirmado ? 'imp-fila-confirmada' : ''}>
                                    <td>{filtrados.length - inicio - index}</td>
                                    <td className="td-nombre">
                                        <div style={{ display:'flex', alignItems:'center', gap:'7px', flexWrap:'wrap' }}>
                                            {item.nombreCompleto}
                                            {item.zona
                                                ? <span className={`zona-tag zona-tag-${item.zona.toLowerCase()}`}>
                                                    {({'XOCHITEPEC':'Xochi','CUAUTLA':'Cuat','JOJUTLA':'Jojut'})[item.zona] ?? item.zona}
                                                  </span>
                                                : <span className="zona-tag zona-tag-sin">Sin entrevista</span>
                                            }
                                            {item.fallecido && (
                                                <span style={{ display:'inline-flex', alignItems:'center', gap:3, background:'#fee2e2', color:'#b91c1c', borderRadius:5, fontSize:10, fontWeight:700, padding:'1px 6px' }}>
                                                    <i className="bi bi-heartbreak-fill" style={{ fontSize:9 }} /> Fallecido
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td>{item.causaPenal}</td>
                                    <td className="td-delito">{item.delito || '—'}</td>
                                    <td>{item.createdAt ? new Date(item.createdAt).toLocaleDateString('es-MX') : '—'}</td>
                                    {tabVista === 'cerrados' && (
                                        <td>
                                            <div style={{ lineHeight: 1.3 }}>
                                                <div style={{ fontWeight: 600, fontSize: 12 }}>{item.numeroCierreCarpeta || '—'}</div>
                                                <div style={{ fontSize: 11, color: '#6b7280' }}>
                                                    {item.fechaCierreCarpeta
                                                        ? new Date(item.fechaCierreCarpeta + 'T00:00:00').toLocaleDateString('es-MX')
                                                        : item.fechaFallecimiento
                                                            ? new Date(item.fechaFallecimiento + 'T00:00:00').toLocaleDateString('es-MX')
                                                            : ''}
                                                </div>
                                            </div>
                                        </td>
                                    )}
                                    <td style={{ textAlign: 'center' }}>
                                        {(item.totalEntrevistas ?? 0) === 0 ? (
                                            <span className="count-badge count-badge-cero">0</span>
                                        ) : (
                                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                                                <span className="count-badge">{item.totalEntrevistas}</span>
                                                {item.ultimaEntrevistaEstado && (() => {
                                                    const cfg = {
                                                        PENDIENTE:   { label: 'Pendiente',   color: '#92400e', bg: '#fef3c7' },
                                                        COMPLETADA:  { label: 'Completada',  color: '#065f46', bg: '#d1fae5' },
                                                        EN_REVISION: { label: 'En revisión', color: '#1e40af', bg: '#dbeafe' },
                                                    }[item.ultimaEntrevistaEstado] ?? { label: item.ultimaEntrevistaEstado, color: '#374151', bg: '#f3f4f6' };
                                                    return (
                                                        <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 4, background: cfg.bg, color: cfg.color, whiteSpace: 'nowrap' }}>
                                                            {cfg.label}
                                                        </span>
                                                    );
                                                })()}
                                            </div>
                                        )}
                                    </td>
                                    <td style={{ textAlign: 'center', paddingRight: 20 }}>
                                        <span className={`count-badge ${(item.totalEvaluaciones ?? 0) === 0 ? 'count-badge-cero' : ''}`}>
                                            {item.totalEvaluaciones ?? 0}
                                        </span>
                                    </td>
                                    <td style={{ textAlign: 'center', padding: '6px 8px' }}>
                                        {item.medidasActivas?.length > 0 ? (
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'center', width: '100%' }}>
                                                {item.medidasActivas.map((m, idx) => (
                                                    <div key={idx} style={{ display: 'grid', gridTemplateColumns: '34px 10px 20px', alignItems: 'center', gap: 4, margin: '0 auto' }}>
                                                        <span className={`tipo-medida-badge ${m.tipo === 'MEDIDA_CAUTELAR' ? 'tipo-mc' : 'tipo-scp'}`} style={{ textAlign: 'center' }}>
                                                            {m.tipo === 'MEDIDA_CAUTELAR' ? 'MC' : 'SCP'}
                                                        </span>
                                                        <span className="medida-estado-dot medida-estado-activo" title="Activo" style={{ justifySelf: 'center' }}></span>
                                                        {m.cumplimiento === 'CUMPLIMIENTO'
                                                            ? <span className="cumpl-icon-tabla cumpl-icon-ok" title="Cumplimiento" style={{ justifySelf: 'center' }}><i className="bi bi-check-lg" /></span>
                                                            : m.cumplimiento === 'INCUMPLIMIENTO'
                                                            ? <span className="cumpl-icon-tabla cumpl-icon-no" title="Incumplimiento" style={{ justifySelf: 'center' }}><i className="bi bi-x-lg" /></span>
                                                            : <span style={{ color: '#6b7280', fontSize: 13, justifySelf: 'center' }}>—</span>
                                                        }
                                                    </div>
                                                ))}
                                                {item.vieneDeMC && <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 1 }}>M.C. → S.C.P.</div>}
                                                {item.vieneDeScp && <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 1 }}>S.C.P. → M.C.</div>}
                                            </div>
                                        ) : item.tipoMedidaActiva ? (
                                            <div style={{ display: 'inline-block', textAlign: 'center' }}>
                                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                                    <span className={`tipo-medida-badge ${item.tipoMedidaActiva === 'MEDIDA_CAUTELAR' ? 'tipo-mc' : 'tipo-scp'}`}>
                                                        {item.tipoMedidaActiva === 'MEDIDA_CAUTELAR' ? 'MC' : 'SCP'}
                                                    </span>
                                                    <span className={`medida-estado-dot medida-estado-${item.estadoMedidaActiva?.toLowerCase()}`}
                                                          title={item.estadoMedidaActiva}></span>
                                                    {item.cumplimientoMedidaActiva === 'CUMPLIMIENTO'
                                                        ? <span className="cumpl-icon-tabla cumpl-icon-ok" title="Cumplimiento"><i className="bi bi-check-lg" /></span>
                                                        : item.cumplimientoMedidaActiva === 'INCUMPLIMIENTO'
                                                        ? <span className="cumpl-icon-tabla cumpl-icon-no" title="Incumplimiento"><i className="bi bi-x-lg" /></span>
                                                        : <span style={{ color: '#d1d5db', fontSize: 12 }}>—</span>
                                                    }
                                                </div>
                                                {item.vieneDeMC && <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 2 }}>M.C. → S.C.P.</div>}
                                                {item.vieneDeScp && <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 2 }}>S.C.P. → M.C.</div>}
                                            </div>
                                        ) : (
                                            <span style={{ color: '#d1d5db', fontSize: 13 }}>—</span>
                                        )}
                                    </td>
                                    <td style={{ textAlign: 'center' }}>
                                        <div className="imp-tooltip-wrap">
                                            <button className="btn-ver" onClick={() => handleVerPerfil(item)}>
                                                <i className="bi bi-folder2-open"></i>
                                            </button>
                                            <span className="imp-tooltip">Ver expediente</span>
                                        </div>
                                    </td>
                                </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>

            {/* ── Drawer Expediente ── */}
            {showPerfil && (
                <div className="exp-overlay" onClick={() => { setShowPerfil(false); setPerfil(null); localStorage.removeItem('volverConsultasBusqueda'); }}>
                    <div className="exp-drawer" onClick={e => e.stopPropagation()}>

                        {/* ── HERO HEADER ── */}
                        <div className="exp-hero">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                {localStorage.getItem('volverConsultasBusqueda') && (
                                    <button style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 12px', fontSize: '0.78rem', fontWeight: 600, background: '#e8f5e9', color: '#376842', border: '1px solid #c8e6c9', borderRadius: 7, cursor: 'pointer' }} onClick={() => {
                                        setShowPerfil(false); setPerfil(null);
                                        window.dispatchEvent(new CustomEvent('navigate', { detail: 'consultas' }));
                                    }}>
                                        <i className="bi bi-search" /> Volver a Búsqueda
                                    </button>
                                )}
                                <button className="exp-close" onClick={() => { setShowPerfil(false); setPerfil(null); localStorage.removeItem('volverConsultasBusqueda'); }}>
                                    <i className="bi bi-x-lg"></i>
                                </button>
                            </div>

                            {cargandoPerfil ? (
                                <div className="exp-hero-loading">
                                    <i className="bi bi-arrow-repeat imp-spin"></i> Cargando expediente…
                                </div>
                            ) : perfil ? (
                                <>
                                    <div className="exp-hero-content">
                                        {/* Foto */}
                                        <div className="exp-avatar-wrap">
                                            {perfil.foto ? (
                                                <img
                                                    src={perfil.foto}
                                                    alt="Foto imputado"
                                                    className="exp-avatar-img"
                                                    onClick={() => setZoomFoto(true)}
                                                    title="Click para ampliar"
                                                />
                                            ) : (
                                                <div className="exp-avatar-iniciales" onClick={() => setZoomFoto(true)} title="Click para ampliar">
                                                    {inicialesFoto(perfil)}
                                                </div>
                                            )}
                                            {puedeEditarFoto && (
                                                <button
                                                    className="exp-avatar-cam"
                                                    onClick={() => fotoInputRef.current?.click()}
                                                    title="Cambiar foto"
                                                    disabled={subiendoFoto}
                                                >
                                                    {subiendoFoto
                                                        ? <i className="bi bi-arrow-repeat imp-spin"></i>
                                                        : <i className="bi bi-camera-fill"></i>}
                                                </button>
                                            )}
                                            <input type="file" accept="image/*" ref={fotoInputRef} style={{ display: 'none' }} onChange={handleFotoChange} />
                                        </div>

                                        {/* Info hero */}
                                        <div className="exp-hero-info">
                                            {(() => {
                                                const ultimaEval = perfil.evaluaciones?.find(e => e.resultado);
                                                const medidasActivas = (perfil.medidas || []).filter(m => ['ACTIVO','SUSTRAIDO','PRISION_PREVENTIVA'].includes(m.estado));
                                                return (
                                                    <div className="exp-hero-badges">
                                                        <span className="exp-badge-causa">
                                                            <i className="bi bi-folder2"></i> {perfil.causaPenal}
                                                        </span>
                                                        {ultimaEval && (
                                                            <span className={`exp-badge-riesgo exp-riesgo-${ultimaEval.resultado?.toLowerCase()}`}>
                                                                <i className="bi bi-shield-fill"></i>
                                                                {resultadoConfig[ultimaEval.resultado]?.label ?? ultimaEval.resultado}
                                                            </span>
                                                        )}
                                                        {!perfil.carpetaCerrada && !perfil.fallecido && medidasActivas.map(medidaActiva => (
                                                            <div key={`cumpl-${medidaActiva.id}`} style={{ position: 'relative', display: 'inline-block' }}>
                                                                <button
                                                                    className={`exp-badge-cumplimiento ${medidaActiva.cumpliendoIncumpliendo === 'CUMPLIMIENTO' ? 'badge-cumplimiento' : medidaActiva.cumpliendoIncumpliendo === 'INCUMPLIMIENTO' ? 'badge-incumplimiento' : 'badge-sin-asignar'}`}
                                                                    onClick={() => setShowCumplimientoMenu(v => v === medidaActiva.id ? null : medidaActiva.id)}
                                                                    disabled={guardandoCumplimiento}
                                                                    title={`Cambiar cumplimiento — ${medidaActiva.tipo === 'MEDIDA_CAUTELAR' ? 'MC' : 'SCP'}`}
                                                                >
                                                                    <i className={`bi ${medidaActiva.cumpliendoIncumpliendo === 'CUMPLIMIENTO' ? 'bi-check-circle-fill' : medidaActiva.cumpliendoIncumpliendo === 'INCUMPLIMIENTO' ? 'bi-x-circle-fill' : 'bi-dash-circle'}`} />
                                                                    {medidaActiva.cumpliendoIncumpliendo === 'CUMPLIMIENTO' ? 'Cumplimiento' : medidaActiva.cumpliendoIncumpliendo === 'INCUMPLIMIENTO' ? 'Incumplimiento' : 'Sin estatus'}
                                                                    <span style={{ fontSize: 10, opacity: 0.7, marginLeft: 2 }}>· {medidaActiva.tipo === 'MEDIDA_CAUTELAR' ? 'MC' : 'SCP'}</span>
                                                                    <i className="bi bi-chevron-down" style={{ fontSize: 10 }} />
                                                                </button>
                                                                {showCumplimientoMenu === medidaActiva.id && (
                                                                    <div className="cumplimiento-menu">
                                                                        <button onClick={() => handleCambiarCumplimiento(medidaActiva.id, 'CUMPLIMIENTO')}>
                                                                            <i className="bi bi-check-circle-fill" style={{ color: '#16a34a' }} /> Cumplimiento
                                                                        </button>
                                                                        <button onClick={() => handleCambiarCumplimiento(medidaActiva.id, 'INCUMPLIMIENTO')}>
                                                                            <i className="bi bi-x-circle-fill" style={{ color: '#dc2626' }} /> Incumplimiento
                                                                        </button>
                                                                        <button onClick={() => handleCambiarCumplimiento(medidaActiva.id, 'SIN_ASIGNAR')}>
                                                                            <i className="bi bi-dash-circle" style={{ color: '#6b7280' }} /> Sin estatus
                                                                        </button>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        ))}
                                                        {perfil.fallecido && (
                                                            <span className="exp-badge-fallecido">
                                                                <i className="bi bi-heartbreak-fill"></i> Fallecido
                                                            </span>
                                                        )}
                                                        {perfil.carpetaCerrada && (
                                                            <span className="exp-badge-cierre">
                                                                <i className="bi bi-folder-x"></i> Carpeta Cerrada
                                                            </span>
                                                        )}
                                                    </div>
                                                );
                                            })()}
                                            <h2 className="exp-hero-nombre">{perfil.nombreCompleto}</h2>
                                            {perfil.delito && (
                                                <p className="exp-hero-delito">
                                                    <i className="bi bi-exclamation-octagon"></i> {perfil.delito}
                                                </p>
                                            )}
                                            {fotoMsg && (
                                                <div className={`imp-foto-msg imp-foto-msg--${fotoMsg.tipo}`} style={{ marginTop: 8 }}>
                                                    <i className={`bi ${fotoMsg.tipo === 'ok' ? 'bi-check-circle-fill' : 'bi-exclamation-triangle-fill'}`} />
                                                    {fotoMsg.texto}
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Stat chips */}
                                    <div className="exp-stats">
                                        <div className="exp-stat">
                                            <span className="exp-stat-num">{perfil.entrevistas?.length ?? 0}</span>
                                            <span className="exp-stat-lbl"><i className="bi bi-journal-text"></i> Entrevistas</span>
                                        </div>
                                        <div className="exp-stat-divider"></div>
                                        <div className="exp-stat">
                                            <span className="exp-stat-num">{perfil.evaluaciones?.length ?? 0}</span>
                                            <span className="exp-stat-lbl"><i className="bi bi-shield-check"></i> Evaluaciones</span>
                                        </div>
                                        <div className="exp-stat-divider"></div>
                                        <div className="exp-stat">
                                            <span className="exp-stat-num">{perfil.medidas?.length ?? 0}</span>
                                            <span className="exp-stat-lbl"><i className="bi bi-card-checklist"></i> Medidas</span>
                                        </div>
                                    </div>
                                </>
                            ) : (
                                <div className="exp-hero-loading">No se pudo cargar el expediente</div>
                            )}
                        </div>

                        {/* ── BODY ── */}
                        {!cargandoPerfil && perfil && (
                            <div className="exp-body">

                                {/* Info cards */}
                                {(() => {
                                    // Última actividad: fecha más reciente entre entrevistas y evaluaciones
                                    const fechasEnt = perfil.entrevistas?.map(e => e.fechaRegistro).filter(Boolean) ?? [];
                                    const fechasEval = perfil.evaluaciones?.map(e => e.fechaSolicitud).filter(Boolean) ?? [];
                                    const todasFechas = [...fechasEnt, ...fechasEval].sort().reverse();
                                    const ultimaActividad = todasFechas[0] ?? null;
                                    return (
                                        <div className="exp-info-grid">
                                            <div className="exp-info-card" style={{ cursor: 'pointer' }} onClick={abrirModalUbicacion} title="Cambiar ubicación del expediente">
                                                <i className="bi bi-folder2-open exp-info-icon exp-icon-blue"></i>
                                                <div style={{ flex: 1 }}>
                                                    <span className="exp-info-label">Ubicación del expediente</span>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                                                        {(() => {
                                                            const ue = perfil.ubicacionExpediente || 'ELABORANDO';
                                                            if (ue === 'CON_PERSONAL') {
                                                                const confirmado = perfil.expedienteConfirmado;
                                                                return (
                                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                                                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#dbeafe', color: '#1e40af', borderRadius: 20, padding: '2px 10px', fontSize: '0.8rem', fontWeight: 700 }}>
                                                                            <i className="bi bi-person-fill" style={{ fontSize: '0.75rem' }} />
                                                                            {perfil.usuarioExpedienteNombre || 'Personal'}
                                                                        </span>
                                                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, background: confirmado ? '#dcfce7' : '#fef3c7', color: confirmado ? '#15803d' : '#92400e', borderRadius: 20, padding: '2px 8px', fontSize: '0.72rem', fontWeight: 700 }}>
                                                                            <i className={`bi ${confirmado ? 'bi-patch-check-fill' : 'bi-hourglass-split'}`} style={{ fontSize: '0.65rem' }} />
                                                                            {confirmado ? 'Confirmado' : 'Pendiente'}
                                                                        </span>
                                                                    </div>
                                                                );
                                                            }
                                                            const cfg = {
                                                                ELABORANDO: { label: 'Elaborando', bg: '#fef3c7', color: '#92400e', icon: 'bi-pencil-fill' },
                                                                EN_ARCHIVO: { label: 'En archivo', bg: '#d1fae5', color: '#065f46', icon: 'bi-archive-fill' },
                                                            }[ue] || { label: ue, bg: '#f3f4f6', color: '#374151', icon: 'bi-question' };
                                                            return (
                                                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: cfg.bg, color: cfg.color, borderRadius: 20, padding: '2px 10px', fontSize: '0.8rem', fontWeight: 700 }}>
                                                                    <i className={`bi ${cfg.icon}`} style={{ fontSize: '0.75rem' }} />
                                                                    {cfg.label}
                                                                </span>
                                                            );
                                                        })()}
                                                        <i className="bi bi-pencil-square" style={{ fontSize: '0.75rem', color: '#9ca3af' }} />
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="exp-info-card">
                                                <i className="bi bi-telephone-fill exp-info-icon exp-icon-green"></i>
                                                <div>
                                                    <span className="exp-info-label">Teléfono / Celular</span>
                                                    <span className="exp-info-value">{perfil.celular || '—'}</span>
                                                </div>
                                            </div>
                                            <div className="exp-info-card">
                                                <i className="bi bi-calendar3 exp-info-icon exp-icon-purple"></i>
                                                <div>
                                                    <span className="exp-info-label">Fecha de registro</span>
                                                    <span className="exp-info-value">
                                                        {perfil.createdAt ? new Date(perfil.createdAt).toLocaleDateString('es-MX', { day: '2-digit', month: 'long', year: 'numeric' }) : '—'}
                                                    </span>
                                                </div>
                                            </div>
                                            {perfil.fallecido ? (
                                                <div className="exp-info-card exp-info-card-fallecido" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 0 }}>
                                                    {/* Cabecera siempre visible — clic para expandir */}
                                                    <button
                                                        onClick={() => setFallDetalleAbierto(v => !v)}
                                                        style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', background: 'none', border: 'none', cursor: 'pointer', padding: 0, textAlign: 'left' }}
                                                    >
                                                        <i className="bi bi-heartbreak-fill exp-info-icon exp-icon-dark" style={{ flexShrink: 0 }}></i>
                                                        <div style={{ flex: 1 }}>
                                                            <span className="exp-info-label">Fecha de fallecimiento</span>
                                                            <span className="exp-info-value">
                                                                {perfil.fechaFallecimiento
                                                                    ? new Date(perfil.fechaFallecimiento + 'T00:00:00').toLocaleDateString('es-MX', { day: '2-digit', month: 'long', year: 'numeric' })
                                                                    : '—'}
                                                            </span>
                                                        </div>
                                                        <i className={`bi bi-chevron-${fallDetalleAbierto ? 'up' : 'down'}`} style={{ fontSize: 11, color: '#b91c1c', flexShrink: 0 }}></i>
                                                    </button>
                                                    {/* Detalle colapsable */}
                                                    {fallDetalleAbierto && (
                                                        <div style={{ width: '100%', marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6, paddingLeft: 4, borderTop: '1px solid #fecaca', paddingTop: 10 }}>
                                                            {perfil.registradoPorFallecimiento && (
                                                                <div className="fall-detalle-row">
                                                                    <span className="fall-detalle-lbl"><i className="bi bi-person-badge-fill" /> Registrado por</span>
                                                                    <span className="fall-detalle-val">{perfil.registradoPorFallecimiento}</span>
                                                                </div>
                                                            )}
                                                            {perfil.quienAviso && (
                                                                <div className="fall-detalle-row">
                                                                    <span className="fall-detalle-lbl"><i className="bi bi-person-fill" /> Quién avisó</span>
                                                                    <span className="fall-detalle-val">{perfil.quienAviso}{perfil.parentescoInformante ? <span style={{ color: '#9ca3af', fontWeight: 400 }}> ({perfil.parentescoInformante})</span> : ''}</span>
                                                                </div>
                                                            )}
                                                            {perfil.comoSeComprobo && (
                                                                <div className="fall-detalle-row">
                                                                    <span className="fall-detalle-lbl"><i className="bi bi-clipboard2-check" /> Cómo se comprobó</span>
                                                                    <span className="fall-detalle-val">{perfil.comoSeComprobo}</span>
                                                                </div>
                                                            )}
                                                            {perfil.noActaDefuncion && (
                                                                <div className="fall-detalle-row">
                                                                    <span className="fall-detalle-lbl"><i className="bi bi-file-text" /> No. acta</span>
                                                                    <span className="fall-detalle-val">{perfil.noActaDefuncion}</span>
                                                                </div>
                                                            )}
                                                            {perfil.observacionesFallecimiento && (
                                                                <div className="fall-detalle-row" style={{ flexDirection: 'column', gap: 2 }}>
                                                                    <span className="fall-detalle-lbl"><i className="bi bi-sticky" /> Observaciones</span>
                                                                    <span className="fall-detalle-val" style={{ fontStyle: 'italic', color: '#4b5563' }}>"{perfil.observacionesFallecimiento}"</span>
                                                                </div>
                                                            )}
                                                            {esAdmin && !perfil.carpetaCerrada && (
                                                                <div style={{ marginTop: 4 }}>
                                                                    {!confirmRevertirFall ? (
                                                                        <button
                                                                            onClick={() => setConfirmRevertirFall(true)}
                                                                            style={{ background: 'none', border: '1.5px solid #dc2626', color: '#dc2626', borderRadius: 7, padding: '4px 12px', fontSize: 11, cursor: 'pointer', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5, transition: 'all 0.15s' }}
                                                                            onMouseEnter={e => { e.currentTarget.style.background = '#dc2626'; e.currentTarget.style.color = '#fff'; }}
                                                                            onMouseLeave={e => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = '#dc2626'; }}
                                                                        >
                                                                            <i className="bi bi-arrow-counterclockwise" /> Revertir fallecimiento
                                                                        </button>
                                                                    ) : (
                                                                        <div style={{ background: '#fef2f2', border: '1.5px solid #fca5a5', borderRadius: 8, padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                                                                            <span style={{ fontSize: 11, color: '#991b1b', fontWeight: 700 }}>
                                                                                <i className="bi bi-exclamation-triangle-fill" style={{ marginRight: 4 }} />
                                                                                ¿Revertir? El imputado regresará a activos.
                                                                            </span>
                                                                            <div style={{ display: 'flex', gap: 6 }}>
                                                                                <button onClick={handleRevertirFallecimiento} disabled={reviertindoFall}
                                                                                    style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: 7, padding: '4px 12px', fontSize: 11, cursor: 'pointer', fontWeight: 700 }}>
                                                                                    {reviertindoFall ? 'Revirtiendo...' : 'Sí, revertir'}
                                                                                </button>
                                                                                <button onClick={() => setConfirmRevertirFall(false)}
                                                                                    style={{ background: '#fff', color: '#555', border: '1px solid #d1d5db', borderRadius: 7, padding: '4px 12px', fontSize: 11, cursor: 'pointer', fontWeight: 600 }}>
                                                                                    Cancelar
                                                                                </button>
                                                                            </div>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            ) : (
                                                <div className="exp-info-card">
                                                    <i className="bi bi-clock-history exp-info-icon exp-icon-orange"></i>
                                                    <div>
                                                        <span className="exp-info-label">Última actividad</span>
                                                        <span className="exp-info-value">
                                                            {ultimaActividad
                                                                ? new Date(ultimaActividad + 'T00:00:00').toLocaleDateString('es-MX', { day: '2-digit', month: 'long', year: 'numeric' })
                                                                : 'Sin actividad'}
                                                        </span>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })()}

                                {/* Banner cierre de carpeta */}
                                {perfil.carpetaCerrada && (
                                    <div className="exp-banner-cierre">
                                        <i className="bi bi-folder-x"></i>
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
                                                <strong style={{ fontSize: 13 }}>Carpeta Cerrada</strong>
                                                <span className="cierre-banner-num">{perfil.numeroCierreCarpeta}</span>
                                                {perfil.estatusCumplimientoCierre && (
                                                    <span className="cierre-banner-estatus">
                                                        {ESTATUS_CIERRE_LABEL[perfil.estatusCumplimientoCierre] ?? perfil.estatusCumplimientoCierre}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="cierre-banner-meta">
                                                {perfil.fechaCierreCarpeta && (
                                                    <span><i className="bi bi-calendar3"></i> Cierre: {new Date(perfil.fechaCierreCarpeta + 'T00:00:00').toLocaleDateString('es-MX', { day: '2-digit', month: 'long', year: 'numeric' })}</span>
                                                )}
                                                {perfil.fechaIngresoCierre && (
                                                    <span><i className="bi bi-calendar-event"></i> Ingreso: {new Date(perfil.fechaIngresoCierre + 'T00:00:00').toLocaleDateString('es-MX', { day: '2-digit', month: 'long', year: 'numeric' })}</span>
                                                )}
                                                {perfil.responsableCierreCarpeta && (
                                                    <span><i className="bi bi-person-fill"></i> {perfil.responsableCierreCarpeta}</span>
                                                )}
                                            </div>
                                            {perfil.motivoCierreCarpeta && (
                                                <div className="cierre-banner-motivo">"{perfil.motivoCierreCarpeta}"</div>
                                            )}
                                            {perfil.notasCierre && (
                                                <div className="cierre-banner-notas">
                                                    <i className="bi bi-sticky"></i> <strong>Notas:</strong> {perfil.notasCierre}
                                                </div>
                                            )}
                                            {(user?.rol === 'ADMINISTRADOR' || user?.rol === 'SUPERADMIN') && (
                                                <div style={{ marginTop: 12 }}>
                                                    {!confirmRevertir ? (
                                                        <button
                                                            onClick={() => setConfirmRevertir(true)}
                                                            style={{ background: 'none', border: '1.5px solid #dc2626', color: '#dc2626', borderRadius: 7, padding: '5px 14px', fontSize: 12, cursor: 'pointer', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6, transition: 'all 0.15s' }}
                                                            onMouseEnter={e => { e.currentTarget.style.background = '#dc2626'; e.currentTarget.style.color = '#fff'; }}
                                                            onMouseLeave={e => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = '#dc2626'; }}
                                                        >
                                                            <i className="bi bi-arrow-counterclockwise" /> Revertir cierre
                                                        </button>
                                                    ) : (
                                                        <div style={{ background: '#fef2f2', border: '1.5px solid #fca5a5', borderRadius: 8, padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                                                            <span style={{ fontSize: 12, color: '#991b1b', fontWeight: 700 }}>
                                                                <i className="bi bi-exclamation-triangle-fill" style={{ marginRight: 5 }} />
                                                                ¿Revertir el cierre de carpeta? El imputado regresará a activos.
                                                            </span>
                                                            <div style={{ display: 'flex', gap: 8 }}>
                                                                <button onClick={handleRevertirCierre} disabled={reviertiendo}
                                                                    style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: 7, padding: '5px 14px', fontSize: 12, cursor: 'pointer', fontWeight: 700 }}>
                                                                    {reviertiendo ? 'Revirtiendo...' : 'Sí, revertir'}
                                                                </button>
                                                                <button onClick={() => setConfirmRevertir(false)}
                                                                    style={{ background: '#fff', color: '#555', border: '1px solid #d1d5db', borderRadius: 7, padding: '5px 14px', fontSize: 12, cursor: 'pointer', fontWeight: 600 }}>
                                                                    Cancelar
                                                                </button>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* ── Banner: confirmar recepción del expediente ── */}
                                {perfil.ubicacionExpediente === 'CON_PERSONAL' &&
                                 perfil.usuarioExpedienteId === user?.id && (
                                    <div style={{
                                        margin: '0 0 14px',
                                        borderRadius: 12,
                                        overflow: 'hidden',
                                        border: perfil.expedienteConfirmado ? '1.5px solid #86efac' : '1.5px solid #fbbf24',
                                        boxShadow: perfil.expedienteConfirmado ? '0 2px 8px rgba(34,197,94,0.12)' : '0 2px 8px rgba(245,158,11,0.15)',
                                    }}>
                                        <div style={{
                                            display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px',
                                            background: perfil.expedienteConfirmado ? 'linear-gradient(135deg,#f0fdf4,#dcfce7)' : 'linear-gradient(135deg,#fffbeb,#fef3c7)',
                                        }}>
                                            <div style={{ width: 38, height: 38, borderRadius: 10, background: perfil.expedienteConfirmado ? '#bbf7d0' : '#fde68a', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                                <i className={`bi ${perfil.expedienteConfirmado ? 'bi-folder-check' : 'bi-folder-exclamation'}`} style={{ color: perfil.expedienteConfirmado ? '#15803d' : '#b45309', fontSize: '1.1rem' }} />
                                            </div>
                                            <div style={{ flex: 1 }}>
                                                <div style={{ fontWeight: 700, fontSize: '0.88rem', color: perfil.expedienteConfirmado ? '#14532d' : '#78350f' }}>
                                                    {perfil.expedienteConfirmado ? 'Expediente en tu poder' : 'Expediente asignado a ti'}
                                                </div>
                                                <div style={{ fontSize: '0.75rem', color: perfil.expedienteConfirmado ? '#16a34a' : '#92400e', marginTop: 2 }}>
                                                    {perfil.expedienteConfirmado
                                                        ? `Confirmado el ${new Date(perfil.fechaConfirmacionExpediente).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' })}`
                                                        : 'Confirma si lo tienes físicamente o repórtalo'}
                                                </div>
                                            </div>
                                            {!perfil.expedienteConfirmado && (
                                                <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                                                    <button
                                                        onClick={handleNoTengoExpediente}
                                                        disabled={reportandoNoTengo || confirmandoExp}
                                                        style={{ padding: '7px 14px', borderRadius: 8, border: '1.5px solid #fca5a5', background: '#fff', color: '#dc2626', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap', opacity: reportandoNoTengo ? 0.6 : 1 }}
                                                    >
                                                        {reportandoNoTengo
                                                            ? <><i className="bi bi-hourglass-split" /> Reportando...</>
                                                            : <><i className="bi bi-x-lg" /> No lo tengo</>}
                                                    </button>
                                                    <button
                                                        onClick={handleConfirmarExpediente}
                                                        disabled={confirmandoExp || reportandoNoTengo}
                                                        style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: '#f59e0b', color: '#fff', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap', opacity: confirmandoExp ? 0.6 : 1 }}
                                                    >
                                                        {confirmandoExp
                                                            ? <><i className="bi bi-hourglass-split" /> Confirmando...</>
                                                            : <><i className="bi bi-check-lg" /> Sí, lo tengo</>}
                                                    </button>
                                                </div>
                                            )}
                                            {perfil.expedienteConfirmado && (
                                                <i className="bi bi-patch-check-fill" style={{ color: '#16a34a', fontSize: '1.3rem', flexShrink: 0 }} />
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* Tabs */}
                                <div className="exp-tabs">
                                    {[
                                        { id: 'entrevistas',  icon: 'bi-journal-text',   label: 'Entrevistas',   count: perfil.entrevistas?.length ?? 0 },
                                        { id: 'evaluaciones', icon: 'bi-shield-check',  label: 'Evaluaciones',  count: perfil.evaluaciones?.length ?? 0 },
                                        { id: 'medidas',      icon: 'bi-card-checklist', label: 'Medidas / SCP', count: perfil.medidas?.length ?? 0 },
                                        { id: 'seguimientos', icon: 'bi-clock-history',  label: 'Seguimientos',  count: conteoSeg },
                                    ].map(t => (
                                        <button
                                            key={t.id}
                                            className={`exp-tab${tabActiva === t.id ? ' exp-tab-active' : ''}`}
                                            onClick={() => setTabActiva(t.id)}
                                        >
                                            <i className={`bi ${t.icon}`}></i>
                                            {t.label}
                                            <span className="exp-tab-count">{t.count}</span>
                                        </button>
                                    ))}
                                </div>

                                {/* Tab content */}
                                <div className="exp-tab-body">
                                    {tabActiva === 'entrevistas' && (
                                        !perfil.entrevistas?.length ? (
                                            <div className="exp-empty">
                                                <i className="bi bi-journal-x"></i>
                                                <span>Sin entrevistas registradas</span>
                                            </div>
                                        ) : (
                                            <table className="exp-tabla">
                                                <thead>
                                                    <tr>
                                                        <th>Folio</th>
                                                        <th>Fecha</th>
                                                        <th>Tipo</th>
                                                        <th>Registrado por</th>
                                                        <th>Estado</th>
                                                        <th style={{ width: 40, textAlign: 'center' }}>VER</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {perfil.entrevistas.map(e => (
                                                        <tr key={e.id} className={`exp-fila-${e.estado?.toLowerCase()}`}>
                                                            <td className="exp-td-mono">{e.folio}</td>
                                                            <td>{e.fechaRegistro}</td>
                                                            <td>{e.tipoSeguimiento ?? '—'}</td>
                                                            <td>{e.registradoPor ?? '—'}</td>
                                                            <td>
                                                                <span className={`estatus-badge ${estatusEntrevistaConfig[e.estado]?.clase}`}>
                                                                    {estatusEntrevistaConfig[e.estado]?.label ?? e.estado}
                                                                </span>
                                                            </td>
                                                            <td>
                                                                <button className="exp-btn-fila-ver" title="Ver formulario completo" onClick={() => {
                                                                    localStorage.setItem('verEntrevistaId', e.id);
                                                                    localStorage.setItem('volverExpedienteId', perfil.id);
                                                                    setShowPerfil(false); setPerfil(null);
                                                                    window.dispatchEvent(new CustomEvent('navigate', { detail: 'entrevista' }));
                                                                }}><i className="bi bi-eye"></i></button>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        )
                                    )}

                                    {tabActiva === 'evaluaciones' && (
                                        !perfil.evaluaciones?.length ? (
                                            <div className="exp-empty">
                                                <i className="bi bi-shield-slash"></i>
                                                <span>Sin evaluaciones de riesgo registradas</span>
                                            </div>
                                        ) : (
                                            <table className="exp-tabla">
                                                <thead>
                                                    <tr>
                                                        <th>Fecha solicitud</th>
                                                        <th>Evaluador</th>
                                                        <th>Resultado</th>
                                                        <th>Estatus</th>
                                                        <th style={{ width: 40, textAlign: 'center' }}>VER</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {perfil.evaluaciones.map(e => (
                                                        <tr key={e.id} className={`exp-fila-${e.estatus?.toLowerCase()}`}>
                                                            <td>{e.fechaSolicitud}</td>
                                                            <td>{e.evaluador ?? '—'}</td>
                                                            <td>
                                                                {e.resultado
                                                                    ? <span className={`riesgo-badge ${resultadoConfig[e.resultado]?.clase}`}>{resultadoConfig[e.resultado]?.label}</span>
                                                                    : <span className="exp-nd">—</span>}
                                                            </td>
                                                            <td>
                                                                <span className={`estatus-badge ${estatusEvalConfig[e.estatus]?.clase}`}>
                                                                    {estatusEvalConfig[e.estatus]?.label ?? e.estatus}
                                                                </span>
                                                            </td>
                                                            <td>
                                                                <button className="exp-btn-fila-ver" title="Ver formulario completo" onClick={() => {
                                                                    localStorage.setItem('verEvaluacionId', e.id);
                                                                    localStorage.setItem('volverExpedienteId', perfil.id);
                                                                    setShowPerfil(false); setPerfil(null);
                                                                    window.dispatchEvent(new CustomEvent('navigate', { detail: 'evaluacion' }));
                                                                }}><i className="bi bi-eye"></i></button>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        )
                                    )}

                                    {tabActiva === 'medidas' && (() => {
                                        const estadoMedidaConfig = {
                                            ACTIVO:             { label: 'Activo',             cls: 'badge-activo' },
                                            SUSTRAIDO:          { label: 'Sustraído',          cls: 'badge-revocado' },
                                            PRISION_PREVENTIVA: { label: 'Prisión Preventiva', cls: 'badge-suspendido' },
                                            FINALIZADO:         { label: 'Finalizado',         cls: 'badge-finalizado' },
                                            SUSTRAIDO:          { label: 'Sustraído',          cls: 'badge-revocado' },
                                            PRISION_PREVENTIVA: { label: 'Prisión Preventiva', cls: 'badge-suspendido' },
                                        };
                                        return !perfil.medidas?.length ? (
                                            <div className="exp-empty">
                                                <i className="bi bi-card-list"></i>
                                                <span>Sin medidas cautelares / SCP registradas</span>
                                            </div>
                                        ) : (
                                            <table className="exp-tabla">
                                                <thead>
                                                    <tr>
                                                        <th>Tipo</th>
                                                        <th>Estado</th>
                                                        <th>Fecha recepción</th>
                                                        <th>Fecha término</th>
                                                        <th style={{ width: 40, textAlign: 'center' }}>VER</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {perfil.medidas.map(m => {
                                                        const tipoLabel = m.tipo === 'MEDIDA_CAUTELAR' ? 'MC' : m.tipo === 'SUSPENSION_CONDICIONAL' ? 'SCP' : m.tipo;
                                                        const est = estadoMedidaConfig[m.estado] || { label: m.estado, cls: '' };
                                                        return (
                                                            <tr key={m.id} className={`exp-fila-${m.estado?.toLowerCase()}`}>
                                                                <td>
                                                                    <span className={`tipo-medida-badge ${m.tipo === 'MEDIDA_CAUTELAR' ? 'tipo-mc' : 'tipo-scp'}`}>
                                                                        {tipoLabel}
                                                                    </span>
                                                                </td>
                                                                <td><span className={`estatus-badge ${est.cls}`}>{est.label}</span></td>
                                                                <td>{m.fechaRecepcion ?? '—'}</td>
                                                                <td>{m.fechaTermino ?? '—'}</td>
                                                                <td>
                                                                    <button className="exp-btn-fila-ver" title="Ver detalle" onClick={() => {
                                                                        localStorage.setItem('verMedidaId', m.id);
                                                                        localStorage.setItem('volverExpedienteId', perfil.id);
                                                                        setShowPerfil(false); setPerfil(null);
                                                                        window.dispatchEvent(new CustomEvent('navigate', { detail: 'medidas' }));
                                                                    }}><i className="bi bi-eye"></i></button>
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        );
                                    })()}

                                    {tabActiva === 'seguimientos' && (
                                        <SeguimientosPanel
                                            imputadoId={perfil.id}
                                            seccion="EXPEDIENTE"
                                            referenciaId={null}
                                            readonly={!(_puedeCrear(user, 'MEDIDAS') || _puedeEditar(user, 'MEDIDAS'))}
                                        />
                                    )}
                                </div>

                                {/* ── Footer de acciones ── */}
                                <div className="exp-footer">
                                    {!perfil.fallecido && !perfil.carpetaCerrada && (() => {
                                        const ultimaEntrevista = perfil.entrevistas?.[perfil.entrevistas.length - 1];
                                        const ultimaEvaluacion = perfil.evaluaciones?.[perfil.evaluaciones.length - 1];

                                        const accionesPorTab = {
                                            entrevistas: {
                                                nueva: onNavigarEntrevista && (user?.rol === 'ADMINISTRADOR' || user?.rol === 'SUPERADMIN' || user?.rol === 'SUPERVISION' || user?.rol === 'EVALUADOR_RIESGO' || user?.rol === 'CORRESPONDENCIA') && {
                                                    label: 'Nueva Entrevista', icon: 'bi-journal-plus',
                                                    action: () => { onNavigarEntrevista(perfil); setShowPerfil(false); setPerfil(null); }
                                                },
                                                ver: ultimaEntrevista && {
                                                    label: 'Ver formulario', icon: 'bi-eye',
                                                    action: () => {
                                                        localStorage.setItem('verEntrevistaId', ultimaEntrevista.id);
                                                        localStorage.setItem('volverExpedienteId', perfil.id);
                                                        setShowPerfil(false); setPerfil(null);
                                                        window.dispatchEvent(new CustomEvent('navigate', { detail: 'entrevista' }));
                                                    }
                                                }
                                            },
                                            evaluaciones: {
                                                nueva: (user?.rol === 'ADMINISTRADOR' || user?.rol === 'SUPERADMIN'  || user?.rol === 'EVALUADOR_RIESGO') && {
                                                    label: 'Nueva Evaluación', icon: 'bi-shield-plus',
                                                    action: () => {
                                                        localStorage.setItem('evaluacionPreset', JSON.stringify({ causaPenal: perfil.causaPenal, nombre: perfil.nombreCompleto }));
                                                        setShowPerfil(false); setPerfil(null);
                                                        window.dispatchEvent(new CustomEvent('navigate', { detail: 'evaluacion' }));
                                                    }
                                                },
                                                ver: ultimaEvaluacion && {
                                                    label: 'Ver formulario', icon: 'bi-eye',
                                                    action: () => {
                                                        localStorage.setItem('verEvaluacionId', ultimaEvaluacion.id);
                                                        setShowPerfil(false); setPerfil(null);
                                                        window.dispatchEvent(new CustomEvent('navigate', { detail: 'evaluacion' }));
                                                    }
                                                }
                                            },
                                            medidas: {
                                                nueva: (user?.rol === 'ADMINISTRADOR' || user?.rol === 'SUPERADMIN'  || user?.rol === 'SUPERVISION') && {
                                                    label: 'Nueva Medida / SCP', icon: 'bi-card-checklist',
                                                    action: () => {
                                                        localStorage.setItem('medidaPreset', JSON.stringify({ causaPenal: perfil.causaPenal, nombre: perfil.nombreCompleto }));
                                                        setShowPerfil(false); setPerfil(null);
                                                        window.dispatchEvent(new CustomEvent('navigate', { detail: 'medidas' }));
                                                    }
                                                },
                                                ver: perfil.medidas?.[0] && {
                                                    label: 'Ver formulario', icon: 'bi-eye',
                                                    action: () => {
                                                        localStorage.setItem('verMedidaId', perfil.medidas[0].id);
                                                        setShowPerfil(false); setPerfil(null);
                                                        window.dispatchEvent(new CustomEvent('navigate', { detail: 'medidas' }));
                                                    }
                                                }
                                            },
                                        };
                                        const { nueva } = accionesPorTab[tabActiva] || {};
                                        return nueva ? (
                                            <button className="exp-action-btn exp-btn-entrevista" onClick={nueva.action}>
                                                <i className={`bi ${nueva.icon}`}></i> {nueva.label}
                                            </button>
                                        ) : null;
                                    })()}
                                    {puedeCierreCarpeta && !perfil.carpetaCerrada && (
                                        <button className="exp-action-btn exp-btn-cierre" onClick={() => {
                                            setShowCierre(true);
                                            setFormCierre(CIERRE_INIT);
                                            setCierreMsg(null);
                                        }}>
                                            <i className="bi bi-folder-x"></i> Cierre de Carpeta
                                        </button>
                                    )}
                                    {puedeFallecimiento && !perfil.fallecido && !perfil.carpetaCerrada && (
                                        <button className="exp-action-btn exp-btn-fallecimiento" onClick={() => {
                                            setShowFallecimiento(true);
                                            setFormFall(FALLECIMIENTO_INIT);
                                            setFallMsg(null);
                                        }}>
                                            <i className="bi bi-heartbreak"></i> Registrar Fallecimiento
                                        </button>
                                    )}
                                    {esAdmin && (
                                        <button className="exp-action-btn exp-btn-editar-datos" onClick={() => {
                                            setFormEditar({
                                                nombre: perfil.nombre || '',
                                                apPaterno: perfil.apPaterno || '',
                                                apMaterno: perfil.apMaterno || '',
                                            });
                                            setEditarConfirmando(false);
                                            setEditarMsg(null);
                                            setShowEditar(true);
                                        }}>
                                            <i className="bi bi-pencil-square"></i> Editar Datos
                                        </button>
                                    )}
                                    {esAdmin && (perfil.entrevistas?.length ?? 0) === 0 && (perfil.evaluaciones?.length ?? 0) === 0 && (perfil.medidas?.length ?? 0) === 0 && (
                                        <button className="exp-action-btn exp-btn-fallecimiento" onClick={() => { setEliminarMsg(null); setShowEliminar(true); }}>
                                            <i className="bi bi-trash-fill"></i> Eliminar
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* ── Modal Cierre de Carpeta ── */}
            {showCierre && perfil && (
                <div className="fall-overlay">
                    <div className="fall-modal">
                        <div className="fall-header fall-header-cierre">
                            <div className="fall-header-icon fall-header-icon-cierre"><i className="bi bi-folder-x" style={{ color: '#fff' }}></i></div>
                            <div>
                                <h3 className="fall-header-title">{cierreConfirmando ? 'Confirmar Cierre de Carpeta' : 'Cierre de Carpeta'}</h3>
                                <p className="fall-header-sub">{perfil.nombreCompleto}</p>
                            </div>
                            <button className="fall-close" onClick={() => { setShowCierre(false); setCierreConfirmando(false); }}>
                                <i className="bi bi-x-lg"></i>
                            </button>
                        </div>

                        {!cierreConfirmando ? (
                            <>
                                <div className="fall-aviso fall-aviso-cierre">
                                    <i className="bi bi-info-circle-fill"></i>
                                    {formCierre.estatusCumplimientoCierre && ESTATUS_SOLO_MEDIDA.has(formCierre.estatusCumplimientoCierre)
                                        ? 'Este estatus finalizará las medidas activas del imputado. El expediente permanecerá abierto para seguir operando.'
                                        : 'Esta acción cierra la carpeta del imputado y finaliza automáticamente todas sus medidas activas. El número de cierre se genera automáticamente.'
                                    }
                                </div>

                                <div className="fall-body">
                                    <div className="fall-field fall-field-full">
                                        <label>Motivo del cierre <span className="fall-req">*</span></label>
                                        <textarea rows={3} placeholder="Describe el motivo del cierre de carpeta..."
                                            value={formCierre.motivoCierreCarpeta}
                                            onChange={e => setFormCierre(p => ({ ...p, motivoCierreCarpeta: toUpperNoAccent(e.target.value) }))} />
                                    </div>
                                    <div className="fall-field fall-field-full" style={{ maxWidth: 260 }}>
                                        <label>Fecha de cierre</label>
                                        <input type="date"
                                            value={formCierre.fechaIngresoCierre}
                                            onChange={e => setFormCierre(p => ({ ...p, fechaIngresoCierre: e.target.value }))} />
                                    </div>
                                    <div className="fall-field fall-field-full">
                                        <label>Estatus al cierre <span className="fall-req">*</span></label>
                                        {(() => {
                                            // Determinar tipo por la medida más reciente
                                            const medidasOrdenadas = [...(perfil?.medidas || [])].sort((a, b) =>
                                                new Date(b.fechaInicio || b.createdAt || 0) - new Date(a.fechaInicio || a.createdAt || 0)
                                            );
                                            const tipoReciente = medidasOrdenadas[0]?.tipo;
                                            const esSCP = tipoReciente === 'SUSPENSION_CONDICIONAL';
                                            return (
                                                <select
                                                    className="cierre-estatus-select"
                                                    value={formCierre.estatusCumplimientoCierre}
                                                    onChange={e => setFormCierre(p => ({ ...p, estatusCumplimientoCierre: e.target.value }))}
                                                >
                                                    <option value="">— Seleccionar estatus —</option>
                                                    {esSCP ? (<>
                                                        <option value="CUMPLIMIENTO_TOTAL_CONDICIONES">Cumplimiento total de condiciones</option>
                                                        <option value="FALLECIMIENTO_IMPUTADO">Fallecimiento</option>
                                                        <option value="REVOCACION_SCP_INCUMPLIMIENTO">Revocación de la SCP por incumplimiento</option>
                                                    </>) : (<>
                                                        <option value="CAMBIO_MEDIDA_SCP">Cambio de medida (modificación a SCP)</option>
                                                        <option value="LEVANTAMIENTO_MEDIDA">Levantamiento de medida</option>
                                                        <option value="PRISION_PREVENTIVA">Prisión preventiva (modificación)</option>
                                                        <option value="ACUERDO_REPARATORIO">Acuerdo reparatorio</option>
                                                        <option value="NO_VINCULACION">No vinculación</option>
                                                        <option value="FALLECIMIENTO_MC">Fallecimiento</option>
                                                        <option value="SENTENCIA_ABSOLUTORIA">Sentencia absolutoria</option>
                                                    </>)}
                                                </select>
                                            );
                                        })()}
                                    </div>
                                    <div className="fall-field fall-field-full">
                                        <label>Notas adicionales</label>
                                        <textarea rows={2} placeholder="Observaciones o notas del cierre (opcional)..."
                                            value={formCierre.notasCierre}
                                            onChange={e => setFormCierre(p => ({ ...p, notasCierre: toUpperNoAccent(e.target.value) }))} />
                                    </div>
                                </div>

                                <div className="fall-footer">
                                    <button className="fall-btn-cancelar" onClick={() => { setShowCierre(false); setCierreConfirmando(false); }}>
                                        Cancelar
                                    </button>
                                    <button className="fall-btn-cierre" onClick={() => {
                                        if (!formCierre.motivoCierreCarpeta.trim()) {
                                            setCierreMsg({ tipo: 'error', texto: 'El motivo del cierre es requerido' });
                                            return;
                                        }
                                        if (!formCierre.estatusCumplimientoCierre) {
                                            setCierreMsg({ tipo: 'error', texto: 'Selecciona el estatus de cumplimiento al cierre' });
                                            return;
                                        }
                                        setCierreMsg(null);
                                        setCierreConfirmando(true);
                                    }}>
                                        <i className="bi bi-arrow-right"></i> Continuar
                                    </button>
                                </div>

                                {cierreMsg && (
                                    <div className={`fall-msg fall-msg--${cierreMsg.tipo}`} style={{ margin: '0 24px 16px' }}>
                                        <i className={`bi ${cierreMsg.tipo === 'ok' ? 'bi-check-circle-fill' : 'bi-exclamation-triangle-fill'}`} />
                                        {cierreMsg.texto}
                                    </div>
                                )}
                            </>
                        ) : (
                            <>
                                <div className="fall-body-resumen">
                                    <div className="cierre-resumen">
                                        <div className="cierre-resumen-titulo">
                                            <i className="bi bi-exclamation-triangle-fill"></i>
                                            {ESTATUS_SOLO_MEDIDA.has(formCierre.estatusCumplimientoCierre)
                                                ? 'Se finalizarán las medidas activas. El expediente seguirá abierto.'
                                                : 'Esta acción no se puede deshacer. La carpeta quedará cerrada permanentemente.'
                                            }
                                        </div>
                                        <div className="cierre-resumen-fila">
                                            <span className="cierre-resumen-label">Imputado</span>
                                            <span className="cierre-resumen-valor">{perfil.nombreCompleto}</span>
                                        </div>
                                        <div className="cierre-resumen-fila">
                                            <span className="cierre-resumen-label">Causa penal</span>
                                            <span className="cierre-resumen-valor">{perfil.causaPenal}</span>
                                        </div>
                                        <div className="cierre-resumen-fila">
                                            <span className="cierre-resumen-label">Estatus al cierre</span>
                                            <span className="cierre-resumen-valor">
                                                {ESTATUS_CIERRE_LABEL[formCierre.estatusCumplimientoCierre] || formCierre.estatusCumplimientoCierre}
                                            </span>
                                        </div>
                                        <div className="cierre-resumen-fila">
                                            <span className="cierre-resumen-label">Motivo</span>
                                            <span className="cierre-resumen-valor cierre-resumen-motivo">{formCierre.motivoCierreCarpeta}</span>
                                        </div>
                                        {formCierre.fechaIngresoCierre && (
                                            <div className="cierre-resumen-fila">
                                                <span className="cierre-resumen-label">Fecha de ingreso</span>
                                                <span className="cierre-resumen-valor">{new Date(formCierre.fechaIngresoCierre + 'T00:00:00').toLocaleDateString('es-MX')}</span>
                                            </div>
                                        )}
                                        {formCierre.notasCierre && (
                                            <div className="cierre-resumen-fila">
                                                <span className="cierre-resumen-label">Notas</span>
                                                <span className="cierre-resumen-valor cierre-resumen-motivo">{formCierre.notasCierre}</span>
                                            </div>
                                        )}
                                        <div className="cierre-resumen-fila">
                                            <span className="cierre-resumen-label">Medidas</span>
                                            <span className="cierre-resumen-valor">
                                                {(() => {
                                                    const activas = perfil.medidas?.filter(m => !['FINALIZADO','LEVANTADO','REVOCADO'].includes(m.estado)) ?? [];
                                                    const soloMedida = ESTATUS_SOLO_MEDIDA.has(formCierre.estatusCumplimientoCierre);
                                                    if (activas.length > 0)
                                                        return soloMedida
                                                            ? `${activas.length} medida(s) serán finalizadas. El expediente permanece abierto.`
                                                            : `${activas.length} medida(s) en curso serán finalizadas y la carpeta quedará cerrada.`;
                                                    return `${perfil.medidas?.length ?? 0} medida(s) registrada(s) — ninguna activa al momento del cierre`;
                                                })()}
                                            </span>
                                        </div>
                                    </div>

                                    {cierreMsg && (
                                        <div className={`fall-msg fall-msg--${cierreMsg.tipo}`} style={{ marginTop: 12 }}>
                                            <i className={`bi ${cierreMsg.tipo === 'ok' ? 'bi-check-circle-fill' : 'bi-exclamation-triangle-fill'}`} />
                                            {cierreMsg.texto}
                                        </div>
                                    )}
                                </div>

                                <div className="fall-footer">
                                    <button className="fall-btn-cancelar" onClick={() => setCierreConfirmando(false)}>
                                        <i className="bi bi-arrow-left"></i> Regresar
                                    </button>
                                    <button className="fall-btn-cierre" onClick={handleGuardarCierre} disabled={guardandoCierre}>
                                        {guardandoCierre
                                            ? <><i className="bi bi-arrow-repeat imp-spin"></i> Guardando…</>
                                            : <><i className="bi bi-folder-x"></i> Confirmar Cierre</>}
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            )}

            {/* ── Modal Registrar Fallecimiento ── */}
            {showFallecimiento && perfil && (
                <div className="fall-overlay">
                    <div className="fall-modal">
                        {/* Header */}
                        <div className="fall-header">
                            <div className="fall-header-icon"><i className="bi bi-heartbreak-fill"></i></div>
                            <div>
                                <h3 className="fall-header-title">Registrar Fallecimiento</h3>
                                <p className="fall-header-sub">{perfil.nombreCompleto}</p>
                            </div>
                            <button className="fall-close" onClick={() => setShowFallecimiento(false)}>
                                <i className="bi bi-x-lg"></i>
                            </button>
                        </div>

                        {/* Advertencia */}
                        <div className="fall-aviso">
                            <i className="bi bi-exclamation-triangle-fill"></i>
                            Esta acción marca al imputado como fallecido y cancela todas las supervisiones activas. No se puede deshacer.
                        </div>

                        {/* Formulario */}
                        <div className="fall-body">
                            <div className="fall-field fall-field-full">
                                <label>Fecha de fallecimiento <span className="fall-req">*</span></label>
                                <input type="date" value={formFall.fechaFallecimiento}
                                    onChange={e => setFormFall(p => ({ ...p, fechaFallecimiento: e.target.value }))} />
                            </div>
                            <div className="fall-field">
                                <label>¿Quién avisó?</label>
                                <input type="text" placeholder="Nombre del informante"
                                    value={formFall.quienAviso}
                                    onChange={e => setFormFall(p => ({ ...p, quienAviso: toUpperNoAccent(e.target.value) }))} />
                            </div>
                            <div className="fall-field">
                                <label>Parentesco</label>
                                <input type="text" placeholder="Relación con el imputado"
                                    value={formFall.parentesco}
                                    onChange={e => setFormFall(p => ({ ...p, parentesco: toUpperNoAccent(e.target.value) }))} />
                            </div>
                            <div className="fall-field">
                                <label>¿Cómo se comprobó?</label>
                                <input type="text" placeholder="Acta, certificado médico..."
                                    value={formFall.comoSeComprobo}
                                    onChange={e => setFormFall(p => ({ ...p, comoSeComprobo: toUpperNoAccent(e.target.value) }))} />
                            </div>
                            <div className="fall-field">
                                <label>No. Acta de defunción</label>
                                <input type="text" placeholder="Número de acta"
                                    value={formFall.noActaDefuncion}
                                    onChange={e => setFormFall(p => ({ ...p, noActaDefuncion: toUpperNoAccent(e.target.value) }))} />
                            </div>
                            <div className="fall-field fall-field-full">
                                <label>Observaciones</label>
                                <textarea rows={3} placeholder="Notas adicionales..."
                                    value={formFall.observacionesFallecimiento}
                                    onChange={e => setFormFall(p => ({ ...p, observacionesFallecimiento: toUpperNoAccent(e.target.value) }))} />
                            </div>

                            {fallMsg && (
                                <div className={`fall-msg fall-msg--${fallMsg.tipo}`}>
                                    <i className={`bi ${fallMsg.tipo === 'ok' ? 'bi-check-circle-fill' : 'bi-exclamation-triangle-fill'}`} />
                                    {fallMsg.texto}
                                </div>
                            )}
                        </div>

                        {/* Footer */}
                        <div className="fall-footer">
                            <button className="fall-btn-cancelar" onClick={() => setShowFallecimiento(false)}>
                                Cancelar
                            </button>
                            <button className="fall-btn-confirmar" onClick={handleGuardarFallecimiento} disabled={guardandoFall}>
                                {guardandoFall
                                    ? <><i className="bi bi-arrow-repeat imp-spin"></i> Guardando…</>
                                    : <><i className="bi bi-heartbreak-fill"></i> Confirmar Fallecimiento</>}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ── Modal Editar Datos ── */}
            {showEditar && perfil && (
                <div className="fall-overlay">
                    <div className="fall-modal">
                        <div className="fall-header fall-header-editar">
                            <div className="fall-header-icon fall-header-icon-editar">
                                <i className="bi bi-pencil-square"></i>
                            </div>
                            <div>
                                <h3 className="fall-header-title">{editarConfirmando ? 'Confirmar cambios' : 'Editar Datos del Imputado'}</h3>
                                <p className="fall-header-sub">{perfil.nombreCompleto}</p>
                            </div>
                            <button className="fall-close" onClick={() => { setShowEditar(false); setEditarConfirmando(false); }}>
                                <i className="bi bi-x-lg"></i>
                            </button>
                        </div>
                        <div className="fall-body">
                            {!editarConfirmando ? (
                                <>
                                    <div className="editar-hint">
                                        <i className="bi bi-info-circle-fill"></i>
                                        Solo se pueden editar nombre y apellidos. La causa penal no se modifica.
                                    </div>
                                    <div className="editar-fields">
                                        <div className="editar-field">
                                            <label>Nombre(s) <span className="req">*</span></label>
                                            <input type="text" placeholder="Nombre(s)" value={formEditar.nombre}
                                                onChange={e => setFormEditar(p => ({ ...p, nombre: toUpperNoAccent(e.target.value) }))} />
                                        </div>
                                        <div className="editar-field">
                                            <label>Apellido Paterno <span className="req">*</span></label>
                                            <input type="text" placeholder="Apellido paterno" value={formEditar.apPaterno}
                                                onChange={e => setFormEditar(p => ({ ...p, apPaterno: toUpperNoAccent(e.target.value) }))} />
                                        </div>
                                        <div className="editar-field">
                                            <label>Apellido Materno</label>
                                            <input type="text" placeholder="Apellido materno (opcional)" value={formEditar.apMaterno}
                                                onChange={e => setFormEditar(p => ({ ...p, apMaterno: toUpperNoAccent(e.target.value) }))} />
                                        </div>
                                    </div>
                                    {editarMsg && (
                                        <div className={`fall-msg fall-msg-${editarMsg.tipo}`} style={{ marginTop: 14 }}>{editarMsg.texto}</div>
                                    )}
                                </>
                            ) : (
                                <>
                                    <div className="editar-confirm-box">
                                        <div className="editar-confirm-row">
                                            <span className="editar-confirm-label">Nuevo</span>
                                            <span className="editar-confirm-val">
                                                {[formEditar.nombre, formEditar.apPaterno, formEditar.apMaterno].filter(Boolean).join(' ')}
                                            </span>
                                        </div>
                                        <div className="editar-confirm-row">
                                            <span className="editar-confirm-label">Anterior</span>
                                            <span className="editar-confirm-old">{perfil.nombreCompleto}</span>
                                        </div>
                                    </div>
                                    <p className="editar-confirm-nota">
                                        <i className="bi bi-arrow-repeat"></i>
                                        El cambio se reflejará en todos los módulos donde aparece este imputado.
                                    </p>
                                </>
                            )}
                        </div>
                        <div className="fall-footer">
                            {!editarConfirmando ? (
                                <>
                                    <button className="fall-btn-cancelar" onClick={() => setShowEditar(false)}>Cancelar</button>
                                    <button className="fall-btn-editar"
                                        onClick={() => {
                                            if (!formEditar.nombre.trim() || !formEditar.apPaterno.trim()) {
                                                setEditarMsg({ tipo: 'error', texto: 'Nombre y apellido paterno son requeridos' });
                                                return;
                                            }
                                            setEditarMsg(null);
                                            setEditarConfirmando(true);
                                        }}>
                                        <i className="bi bi-arrow-right"></i> Continuar
                                    </button>
                                </>
                            ) : (
                                <>
                                    <button className="fall-btn-cancelar" onClick={() => setEditarConfirmando(false)}>
                                        <i className="bi bi-arrow-left"></i> Volver
                                    </button>
                                    <button className="fall-btn-editar" onClick={handleGuardarEdicion} disabled={guardandoEditar}>
                                        {guardandoEditar
                                            ? <><i className="bi bi-hourglass-split"></i> Guardando...</>
                                            : <><i className="bi bi-check-lg"></i> Confirmar Cambios</>}
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Zoom foto */}
            {zoomFoto && perfil && (
                <div className="imp-zoom-overlay" onClick={() => setZoomFoto(false)}>
                    {perfil.foto
                        ? <img src={perfil.foto} alt="Foto ampliada" className="imp-zoom-img" />
                        : <div className="imp-zoom-iniciales">{inicialesFoto(perfil)}</div>
                    }
                    <button className="imp-zoom-close" onClick={() => setZoomFoto(false)}>
                        <i className="bi bi-x-lg"></i>
                    </button>
                </div>
            )}

            {/* ── Modal Eliminar Imputado ── */}
            {showEliminar && perfil && (
                <div className="fall-overlay">
                    <div className="fall-modal fall-modal-eliminar">
                        <div className="fall-header fall-header-eliminar">
                            <div className="fall-header-icon fall-header-icon-eliminar">
                                <i className="bi bi-trash-fill"></i>
                            </div>
                            <div className="fall-header-info">
                                <h3 className="fall-header-title">Eliminar Imputado</h3>
                                <p className="fall-header-sub">{perfil.nombre} {perfil.apPaterno} {perfil.apMaterno}</p>
                            </div>
                            <button className="fall-close" onClick={() => setShowEliminar(false)}><i className="bi bi-x-lg"></i></button>
                        </div>
                        <div className="fall-body">
                            <p style={{ textAlign: 'center', color: '#374151', margin: '16px 0' }}>
                                ¿Estás seguro de que deseas eliminar este imputado? Esta acción <strong>no se puede deshacer</strong>.
                            </p>
                            {eliminarMsg && (
                                <div className={`fall-msg ${eliminarMsg.tipo === 'ok' ? 'fall-msg--ok' : 'fall-msg--error'}`}>
                                    {eliminarMsg.texto}
                                </div>
                            )}
                        </div>
                        <div className="fall-footer">
                            <button className="fall-btn-cancelar" onClick={() => setShowEliminar(false)} disabled={eliminandoImp}>Cancelar</button>
                            <button className="fall-btn-confirmar fall-btn-eliminar" disabled={eliminandoImp} onClick={async () => {
                                setEliminandoImp(true);
                                try {
                                    const res = await eliminarImputado(perfil.id);
                                    if (res.data.ok) {
                                        setShowEliminar(false);
                                        setShowPerfil(false);
                                        setPerfil(null);
                                        setDatos(prev => prev.filter(i => i.id !== perfil.id));
                                    } else {
                                        setEliminarMsg({ tipo: 'error', texto: res.data.message });
                                    }
                                } catch {
                                    setEliminarMsg({ tipo: 'error', texto: 'Error al eliminar el imputado.' });
                                } finally {
                                    setEliminandoImp(false);
                                }
                            }}>
                                {eliminandoImp ? 'Eliminando...' : 'Sí, eliminar'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ── Modal: Ubicación física del expediente ───────────────────── */}
            {showUbicacion && perfil && (
                <div className="modal-overlay" onClick={() => setShowUbicacion(false)}>
                    <div onClick={e => e.stopPropagation()} style={{
                        background: '#fff', borderRadius: 18, width: '100%', maxWidth: 440,
                        boxShadow: '0 24px 60px rgba(0,0,0,0.18), 0 4px 16px rgba(0,0,0,0.08)',
                        overflow: 'hidden', animation: 'fadeInUp .2s ease',
                    }}>
                        {/* Header */}
                        <div style={{ background: 'linear-gradient(135deg,#1e40af 0%,#3b82f6 100%)', padding: '20px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                <div style={{ width: 42, height: 42, borderRadius: 12, background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <i className="bi bi-folder2-open" style={{ color: '#fff', fontSize: '1.2rem' }} />
                                </div>
                                <div>
                                    <div style={{ color: '#fff', fontWeight: 700, fontSize: '1rem', lineHeight: 1.2 }}>Ubicación del expediente</div>
                                    <div style={{ color: 'rgba(255,255,255,0.75)', fontSize: '0.78rem', marginTop: 2 }}>{perfil.nombreCompleto}</div>
                                </div>
                            </div>
                            <button onClick={() => setShowUbicacion(false)} style={{ background: 'rgba(255,255,255,0.15)', border: 'none', borderRadius: 8, width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#fff', fontSize: '1rem' }}>
                                <i className="bi bi-x-lg" />
                            </button>
                        </div>

                        {/* Body */}
                        <div style={{ padding: '22px 24px' }}>
                            <p style={{ margin: '0 0 16px', fontSize: '0.82rem', color: '#64748b', fontWeight: 500 }}>
                                Selecciona dónde se encuentra actualmente el expediente físico:
                            </p>

                            {/* Opciones */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 18 }}>
                                {[
                                    { val: 'ELABORANDO',   label: 'Elaborando',   desc: 'En proceso de elaboración',          icon: 'bi-pencil-square', bg: '#fffbeb', color: '#b45309', border: '#f59e0b', ring: '#fef3c7' },
                                    { val: 'CON_PERSONAL', label: 'Con personal', desc: 'Asignado a un miembro del personal',  icon: 'bi-person-badge',  bg: '#eff6ff', color: '#1d4ed8', border: '#3b82f6', ring: '#dbeafe' },
                                    { val: 'EN_ARCHIVO',   label: 'En archivo',   desc: 'Guardado en el archivo físico',       icon: 'bi-archive',       bg: '#f0fdf4', color: '#15803d', border: '#22c55e', ring: '#dcfce7' },
                                ].map(op => {
                                    const sel = ubicEstado === op.val;
                                    return (
                                        <div
                                            key={op.val}
                                            onClick={() => setUbicEstado(op.val)}
                                            style={{
                                                display: 'flex', alignItems: 'center', gap: 14,
                                                padding: '13px 16px', borderRadius: 12, cursor: 'pointer',
                                                border: `2px solid ${sel ? op.border : '#e2e8f0'}`,
                                                background: sel ? op.ring : '#fafafa',
                                                boxShadow: sel ? `0 0 0 3px ${op.ring}` : 'none',
                                                transition: 'all .15s',
                                            }}
                                        >
                                            <div style={{ width: 40, height: 40, borderRadius: 10, background: op.bg, border: `1.5px solid ${sel ? op.border : '#e5e7eb'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'all .15s' }}>
                                                <i className={`bi ${op.icon}`} style={{ color: op.color, fontSize: '1.1rem' }} />
                                            </div>
                                            <div style={{ flex: 1 }}>
                                                <div style={{ fontWeight: 700, fontSize: '0.9rem', color: sel ? op.color : '#1e293b' }}>{op.label}</div>
                                                <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: 1 }}>{op.desc}</div>
                                            </div>
                                            <div style={{ width: 20, height: 20, borderRadius: '50%', border: `2px solid ${sel ? op.border : '#cbd5e1'}`, background: sel ? op.border : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'all .15s' }}>
                                                {sel && <i className="bi bi-check" style={{ color: '#fff', fontSize: '0.7rem', fontWeight: 900 }} />}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Selector de usuario (solo CON_PERSONAL) */}
                            {ubicEstado === 'CON_PERSONAL' && (
                                <div style={{ background: '#eff6ff', border: '1.5px solid #bfdbfe', borderRadius: 10, padding: '14px 16px', marginBottom: 18 }}>
                                    <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1d4ed8', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                                        <i className="bi bi-person-check-fill" />
                                        ¿Quién tiene el expediente?
                                    </label>
                                    <select
                                        value={ubicUsuarioId}
                                        onChange={e => setUbicUsuarioId(e.target.value)}
                                        style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1.5px solid #93c5fd', fontSize: '0.88rem', background: '#fff', color: '#1e293b', outline: 'none', cursor: 'pointer' }}
                                    >
                                        <option value="">— Selecciona un usuario —</option>
                                        {usuariosActivos.map(u => (
                                            <option key={u.id} value={u.id}>{u.nombre}</option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            {/* Botones */}
                            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                                <button onClick={() => setShowUbicacion(false)} style={{ padding: '9px 20px', borderRadius: 9, border: '1.5px solid #e2e8f0', background: '#fff', color: '#64748b', fontWeight: 600, cursor: 'pointer', fontSize: '0.88rem' }}>
                                    Cancelar
                                </button>
                                <button
                                    onClick={handleGuardarUbicacion}
                                    disabled={guardandoUbic || (ubicEstado === 'CON_PERSONAL' && !ubicUsuarioId)}
                                    style={{ padding: '9px 22px', borderRadius: 9, border: 'none', background: 'linear-gradient(135deg,#1e40af,#3b82f6)', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: 7, opacity: (guardandoUbic || (ubicEstado === 'CON_PERSONAL' && !ubicUsuarioId)) ? 0.55 : 1, transition: 'opacity .15s' }}
                                >
                                    {guardandoUbic
                                        ? <><i className="bi bi-hourglass-split" /> Guardando...</>
                                        : <><i className="bi bi-check-lg" /> Guardar</>}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Imputados;
