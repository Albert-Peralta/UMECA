import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { useFormGuard } from '../context/FormGuardContext';
import gobiernoImg from '../assets/gobierno-mexico.png';
import logoMorelos from '../assets/logo-morelos-nuevo.png';
import footerDorado from '../assets/footer-dorado.png';
import footerVerde from '../assets/footer-verde.png';
import './Dashboard.css';
import Historico from './Historico';
import GestionUsuarios from './GestionUsuarios';
import EntrevistaEncuadre from './EntrevistaEncuadre';
import Imputados from './Imputados';
import EvaluacionRiesgos from './EvaluacionRiesgos';
import SeguimientoCasos from './SeguimientoCasos';
import Supervision from './Supervision';
import Estadisticas from './Estadisticas';
import Bitacora from './Bitacora';
import ConsultaRegistros from './ConsultaRegistros';
import SuspensionCondicional from './SuspensionCondicional';
import ReporteDiario from './ReporteDiario';
import PrimerLogin from './PrimerLogin';
import Perfil from './Perfil';
import Correspondencia from './Correspondencia';
import ControlOficios from './ControlOficios';
import ExpedientesAnteriores from './ExpedientesAnteriores';
import { getContadoresCorrespondencia, getMisAsignados } from '../api/correspondenciaApi';
import { getContadores as getContadoresOficios } from '../api/controlOficiosApi';
import { getExpedientesPendientesCount } from '../api/imputadosApi';
import { getNoLeidosChat } from '../api/chatApi';
import MensajesAdmin from './MensajesAdmin';
import MensajesPersonal from './MensajesPersonal';
import MensajeAdminModal from '../components/MensajeAdminModal';

// ── Menú por rol ──────────────────────────────────────────────────────────────
// Cada entrada puede ser un ítem de navegación (con key e icon) o un separador visual.
// La key coincide con el case en renderContent() y se persiste en localStorage.
const menuPorRol = {
    SUPERADMIN: [
        { separator: true,   label: 'General' },
        { key: 'imputados',  label: 'Imputados',              icon: 'bi bi-person' },
        { key: 'graficas',   label: 'Estadísticas',           icon: 'bi bi-bar-chart' },
        { key: 'reporte',    label: 'Reporte Diario',         icon: 'bi bi-clipboard-data' },
        { key: 'bitacora',   label: 'Bitácora',               icon: 'bi bi-journal-text' },
        { key: 'usuarios',   label: 'Gestión de usuarios',    icon: 'bi bi-people' },
        { separator: true,   label: 'Supervisión' },
        { key: 'entrevista', label: 'Entrevista de encuadre', icon: 'bi bi-journal-text' },
        { key: 'medidas',    label: 'Medidas y Suspensiones', icon: 'bi bi-card-checklist' },
        { key: 'supervision',label: 'Supervisión',            icon: 'bi bi-eye' },
        { separator: true,   label: 'Evaluación' },
        { key: 'evaluacion',  label: 'Evaluación de riesgos',  icon: 'bi bi-shield-check' },
        { key: 'consultas',   label: 'Consulta de Registros',  icon: 'bi bi-search' },
        { key: 'suspension',  label: 'Suspensión Condicional', icon: 'bi bi-hourglass-split' },
        { separator: true,   label: 'Oficios' },
        { key: 'correspondencia',  label: 'Correspondencia',    icon: 'bi bi-envelope-paper' },
        { key: 'control-oficios',  label: 'Control de Oficios', icon: 'bi bi-file-earmark-text' },
        { separator: true,   label: 'Histórico' },
        { key: 'expedientes', label: 'Expedientes Anteriores', icon: 'bi bi-archive' },
        // { separator: true,   label: 'Comunicados' },
        // { key: 'mensajes',    label: 'Mensajes al personal',   icon: 'bi bi-megaphone' },
    ],
    ADMINISTRADOR: [
        { separator: true,   label: 'General' },
        { key: 'imputados',  label: 'Imputados',              icon: 'bi bi-person' },
        { key: 'graficas',   label: 'Estadísticas',           icon: 'bi bi-bar-chart' },
        { key: 'reporte',    label: 'Reporte Diario',         icon: 'bi bi-clipboard-data' },
        { key: 'bitacora',   label: 'Bitácora',               icon: 'bi bi-journal-text' },
        { separator: true,   label: 'Supervisión' },
        { key: 'entrevista', label: 'Entrevista de encuadre', icon: 'bi bi-journal-text' },
        { key: 'medidas',    label: 'Medidas y Suspensiones', icon: 'bi bi-card-checklist' },
        { separator: true,   label: 'Evaluación' },
        { key: 'evaluacion',  label: 'Evaluación de riesgos',  icon: 'bi bi-shield-check' },
        { key: 'consultas',   label: 'Consulta de Registros',  icon: 'bi bi-search' },
        { key: 'suspension',  label: 'Suspensión Condicional', icon: 'bi bi-hourglass-split' },
        { separator: true,   label: 'Oficios' },
        { key: 'correspondencia',  label: 'Correspondencia',    icon: 'bi bi-envelope-paper' },
        { key: 'control-oficios',  label: 'Control de Oficios', icon: 'bi bi-file-earmark-text' },
        { separator: true,   label: 'Histórico' },
        { key: 'expedientes', label: 'Expedientes Anteriores', icon: 'bi bi-archive' },
        // { separator: true,   label: 'Comunicados' },
        // { key: 'mensajes',    label: 'Mensajes al personal',   icon: 'bi bi-megaphone' },
    ],
    SUPERVISION: [
        { separator: true,   label: 'General' },
        { key: 'imputados',  label: 'Imputados',              icon: 'bi bi-person' },
        { key: 'reporte',    label: 'Reporte Diario',         icon: 'bi bi-clipboard-data' },
        { separator: true,   label: 'Supervisión' },
        { key: 'entrevista', label: 'Entrevista de encuadre', icon: 'bi bi-journal-text' },
        { key: 'medidas',    label: 'Medidas y Suspensiones', icon: 'bi bi-card-checklist' },
        { separator: true,   label: 'Evaluación' },
        { key: 'evaluacion',  label: 'Evaluación de riesgos',  icon: 'bi bi-shield-check' },
        { key: 'consultas',   label: 'Consulta de Registros',  icon: 'bi bi-search' },
        { separator: true,   label: 'Oficios' },
        { key: 'correspondencia',  label: 'Correspondencia',        icon: 'bi bi-envelope-paper' },
        { key: 'control-oficios',  label: 'Control de Oficios',     icon: 'bi bi-file-earmark-text' },
        { separator: true,   label: 'Histórico' },
        { key: 'expedientes',     label: 'Expedientes Anteriores', icon: 'bi bi-archive' },
        // { separator: true,   label: 'Comunicados' },
        // { key: 'comunicados', label: 'Comunicados',               icon: 'bi bi-megaphone' },
    ],
    EVALUADOR_RIESGO: [
        { separator: true,   label: 'General' },
        { key: 'imputados',   label: 'Imputados',              icon: 'bi bi-people' },
        { key: 'reporte',     label: 'Reporte Diario',         icon: 'bi bi-clipboard-data' },
        { separator: true,   label: 'Supervisión' },
        { key: 'entrevista',  label: 'Entrevista de Encuadre', icon: 'bi bi-journal-text' },
        { key: 'medidas',     label: 'Medidas y Suspensiones', icon: 'bi bi-card-checklist' },
        { separator: true,   label: 'Evaluación' },
        { key: 'evaluacion',  label: 'Evaluación de riesgos',  icon: 'bi bi-shield-check' },
        { key: 'consultas',   label: 'Consulta de Registros',  icon: 'bi bi-search' },
        { key: 'suspension',  label: 'Suspensión Condicional', icon: 'bi bi-hourglass-split' },
        { separator: true,   label: 'Oficios' },
        { key: 'correspondencia',  label: 'Correspondencia',        icon: 'bi bi-envelope-paper' },
        { key: 'control-oficios',  label: 'Control de Oficios',     icon: 'bi bi-file-earmark-text' },
        { separator: true,   label: 'Histórico' },
        { key: 'expedientes',     label: 'Expedientes Anteriores', icon: 'bi bi-archive' },
        // { separator: true,   label: 'Comunicados' },
        // { key: 'comunicados', label: 'Comunicados',               icon: 'bi bi-megaphone' },
    ],
    CORRESPONDENCIA: [
        { separator: true,        label: 'General' },
        { key: 'imputados',       label: 'Imputados',           icon: 'bi bi-people' },
        { key: 'graficas',        label: 'Estadísticas',        icon: 'bi bi-bar-chart' },
        { key: 'reporte',         label: 'Reporte Diario',      icon: 'bi bi-clipboard-data' },
        { separator: true,        label: 'Supervisión' },
        { key: 'entrevista',      label: 'Entrevista de encuadre', icon: 'bi bi-journal-text' },
        { separator: true,        label: 'Oficios' },
        { key: 'correspondencia',  label: 'Correspondencia',     icon: 'bi bi-envelope-paper' },
        { key: 'control-oficios',  label: 'Control de Oficios',  icon: 'bi bi-file-earmark-text' },
        // { separator: true,        label: 'Comunicados' },
        // { key: 'comunicados',     label: 'Comunicados',          icon: 'bi bi-megaphone' },
    ],
};

// ── Shell principal del sistema ───────────────────────────────────────────────
// Controla la navegación entre módulos mediante activeMenu. El componente activo
// se monta en renderContent() sin desmontarse hasta que el usuario cambia de sección
// (lazy-mount por switch, no lazy import). La última sección visitada se restaura
// desde localStorage al recargar la página.
const Dashboard = () => {
    const { user, logout, login } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();

    const getValidKey = (hash) => {
        const items = menuPorRol[user?.rol] || [];
        const extraKeys = (user?.modulosExtra || []).filter(e => e.puedeVer).map(e => {
            const cfg = { EVALUACION: 'evaluacion', ENTREVISTA: 'entrevista', MEDIDAS: 'medidas',
                SUPERVISION: 'supervision', CONSULTAS: 'consultas', SUSPENSION: 'suspension',
                CORRESPONDENCIA: 'correspondencia', CONTROL_OFICIOS: 'control-oficios',
                ESTADISTICAS: 'graficas', EXPEDIENTES: 'expedientes' };
            return cfg[e.modulo];
        }).filter(Boolean);
        const keys = [...items.filter(i => !i.separator).map(i => i.key), ...extraKeys, 'perfil'];
        const key = hash.replace('#', '');
        return keys.includes(key) ? key : (keys[0] || 'imputados');
    };

    const [activeMenu, setActiveMenu] = useState(() => getValidKey(window.location.hash));
    const [moduloResetKey, setModuloResetKey] = useState({});
    const [avatarSrc, setAvatarSrc] = useState(null);
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [corrPendientes,        setCorrPendientes]        = useState(0);
    const [oficiosPendientes,     setOficiosPendientes]     = useState(0);
    const [expedientesPendientes, setExpedientesPendientes] = useState(0);
    const [chatNoLeidos,          setChatNoLeidos]          = useState(0);
    const [guardConfirm, setGuardConfirm] = useState(null); // key pendiente de navegar
    const { isFormDirty, setFormDirty } = useFormGuard();
    const [alertaCorrPend, setAlertaCorrPend] = useState(null); // número de pendientes para modal
    const alertaEsInicial = useRef(!sessionStorage.getItem('alertaCorrMostrada')); // false si ya se vio antes en esta sesión

    // Si el token desaparece (logout en otra pestaña o navegación por historial), cierra sesión
    useEffect(() => {
        const token = localStorage.getItem('token');
        if (!token) {
            logout();
            navigate('/', { replace: true });
        }
    }, []);

    // Carga el avatar al montar y cuando cambia el usuario
    useEffect(() => {
        if (user?.id) {
            setAvatarSrc(localStorage.getItem(`avatar_${user.id}`) || null);
        }
    }, [user?.id]);

    // Carga y refresca el contador de correspondencia pendiente cada 10 s
    useEffect(() => {
        const tieneCorr = menuItems.some(i => i.key === 'correspondencia');
        // CORRESPONDENCIA solo registra; no tiene contadores de pendientes
        if (!tieneCorr || user?.rol === 'CORRESPONDENCIA') return;

        const rol = user?.rol;
        const esPersonal = rol === 'SUPERVISION' || rol === 'EVALUADOR_RIESGO';

        const cargarContadores = async () => {
            try {
                const res = await getContadoresCorrespondencia();
                if (res.data?.ok) {
                    const d = res.data.data || {};
                    setCorrPendientes(esPersonal ? (d.misAsignados || 0) : (d.pendientesAdmin || 0));
                }
            } catch { /* silencioso */ }
        };

        cargarContadores();
        // Polling cada 10 s para refrescar el badge rápidamente
        const id = setInterval(cargarContadores, 10_000);
        // Refresco inmediato cuando Correspondencia emite un cambio de asignación
        const handler = () => cargarContadores();
        window.addEventListener('corr-contadores-cambio', handler);
        return () => {
            clearInterval(id);
            window.removeEventListener('corr-contadores-cambio', handler);
        };
    }, [user?.rol]);

    // ── Alerta de pendientes de correspondencia ────────────────────────────────
    useEffect(() => {
        let primeraVez = true;
        const verificar = async () => {
            try {
                const res = await getMisAsignados();
                const lista = res.data?.data || [];
                const pendientes = lista.filter(r =>
                    r.estado !== 'FINALIZADO' && r.estado !== 'CANCELADO' && r.estado !== 'ARCHIVADO'
                ).length;
                if (pendientes > 0) {
                    const yaVio = sessionStorage.getItem('alertaCorrMostrada');
                    if (!yaVio || !primeraVez) {
                        alertaEsInicial.current = primeraVez;
                        setAlertaCorrPend(pendientes);
                        sessionStorage.setItem('alertaCorrMostrada', '1');
                    }
                }
                primeraVez = false;
            } catch { /* silencioso */ }
        };

        // Solo para roles que reciben asignaciones
        const rol = user?.rol;
        const aplica = rol === 'SUPERVISION' || rol === 'EVALUADOR_RIESGO' ||
                       rol === 'CORRESPONDENCIA' || rol === 'ADMINISTRADOR' || rol === 'SUPERADMIN';
        if (!aplica) return;

        verificar();
        const intervalo = setInterval(verificar, 120 * 60 * 1000); // cada 2 hrs.
        return () => clearInterval(intervalo);
    }, [user?.rol]);

    // Carga y refresca el contador de oficios pendientes cada 30 s
    useEffect(() => {
        const cargar = async () => {
            try {
                const res = await getContadoresOficios();
                if (res.data?.ok) setOficiosPendientes(res.data.data?.pendientes ?? 0);
            } catch { /* silencioso */ }
        };
        cargar();
        const id = setInterval(cargar, 10_000);
        const handler = () => cargar();
        window.addEventListener('oficios-contadores-cambio', handler);
        return () => {
            clearInterval(id);
            window.removeEventListener('oficios-contadores-cambio', handler);
        };
    }, [user?.rol]);

    // Carga y refresca el contador de expedientes asignados sin confirmar
    useEffect(() => {
        const cargar = async () => {
            try {
                const res = await getExpedientesPendientesCount();
                if (res.data?.ok) setExpedientesPendientes(res.data.data ?? 0);
            } catch { /* silencioso */ }
        };
        cargar();
        const id = setInterval(cargar, 30_000);
        const handler = () => cargar();
        window.addEventListener('expediente-confirmado', handler);
        return () => {
            clearInterval(id);
            window.removeEventListener('expediente-confirmado', handler);
        };
    }, [user?.rol]);

    // Contador de mensajes no leídos del Chat General
    useEffect(() => {
        const cargar = async () => {
            try {
                const res = await getNoLeidosChat();
                if (res.data?.ok) setChatNoLeidos(res.data.data ?? 0);
            } catch { /* silencioso */ }
        };
        cargar();
        const id = setInterval(cargar, 30_000);
        return () => clearInterval(id);
    }, [user?.rol]);

    // Al abrir el tab de chat, resetear el contador local
    useEffect(() => {
        if (activeMenu === 'mensajes' || activeMenu === 'comunicados') {
            setChatNoLeidos(0);
        }
    }, [activeMenu]);

    // Sincroniza activeMenu con el hash cuando el usuario usa las flechas del navegador
    useEffect(() => {
        setActiveMenu(getValidKey(location.hash));
    }, [location.hash]);

    // Permite que cualquier módulo dispare window.dispatchEvent(new CustomEvent('navigate', {detail:'evaluacion'}))
    // para cambiar de sección sin pasar props hacia arriba.
    useEffect(() => {
        const handler = (e) => {
            const key = e.detail;
            const items = menuPorRol[user?.rol] || [];
            const keys = items.filter(i => !i.separator).map(i => i.key);
            const rutasAuxiliares = ['entrevista', 'medidas', 'evaluacion'];
            if (keys.includes(key) || rutasAuxiliares.includes(key)) navegarA(key);
        };
        window.addEventListener('navigate', handler);
        return () => window.removeEventListener('navigate', handler);
    }, [user?.rol]);

    // Escucha cambios de avatar desde Perfil (mismo tab)
    useEffect(() => {
        const handler = () => {
            if (user?.id) setAvatarSrc(localStorage.getItem(`avatar_${user.id}`) || null);
        };
        window.addEventListener('avatar-updated', handler);
        return () => window.removeEventListener('avatar-updated', handler);
    }, [user?.id]);

    // Cambia de sección actualizando el hash — el navegador registra la entrada en su historial
    const navegarA = useCallback((key) => {
        if (isFormDirty()) {
            setGuardConfirm(key);
            setSidebarOpen(false);
            return;
        }
        // Si ya estamos en el módulo, resetear su vista interna (volver a lista)
        if (activeMenu === key) {
            setModuloResetKey(prev => ({ ...prev, [key]: (prev[key] || 0) + 1 }));
        }
        navigate(`/dashboard#${key}`);
        setSidebarOpen(false);
    }, [isFormDirty, navigate, activeMenu]);

    const confirmarNavegacion = () => {
        setFormDirty(false);
        const key = guardConfirm;
        setModuloResetKey(prev => ({ ...prev, [key]: (prev[key] || 0) + 1 }));
        navigate(`/dashboard#${key}`);
        setGuardConfirm(null);
    };

    const handleLogout = () => {
        logout();
        navigate('/', { replace: true });
    };

    const getInitials = () => {
        if (!user) return 'U';
        return [user.nombre, user.apPaterno]
            .filter(Boolean).map(s => s.charAt(0).toUpperCase()).join('');
    };

    const nombreSidebar = [user?.nombre, user?.apPaterno].filter(Boolean).join(' ');

    // Módulos extra asignados por SUPERADMIN a este usuario
    const MODULO_EXTRA_CONFIG = {
        EVALUACION:    { key: 'evaluacion',   label: 'Evaluación de riesgos',  icon: 'bi bi-shield-check',       grupo: 'Evaluación' },
        ENTREVISTA:    { key: 'entrevista',   label: 'Entrevista de encuadre', icon: 'bi bi-journal-text',       grupo: 'Supervisión' },
        MEDIDAS:       { key: 'medidas',      label: 'Medidas y Suspensiones', icon: 'bi bi-card-checklist',     grupo: 'Supervisión' },
        SUPERVISION:   { key: 'supervision',  label: 'Supervisión',            icon: 'bi bi-eye',                grupo: 'Supervisión' },
        CONSULTAS:     { key: 'consultas',    label: 'Consulta de Registros',  icon: 'bi bi-search',             grupo: 'Evaluación' },
        SUSPENSION:    { key: 'suspension',   label: 'Suspensión Condicional', icon: 'bi bi-hourglass-split',    grupo: 'Evaluación' },
        CORRESPONDENCIA:  { key: 'correspondencia',  label: 'Correspondencia',    icon: 'bi bi-envelope-paper',      grupo: 'Oficios' },
        CONTROL_OFICIOS:  { key: 'control-oficios',  label: 'Control de Oficios', icon: 'bi bi-file-earmark-text',   grupo: 'Oficios' },
        ESTADISTICAS:  { key: 'graficas',     label: 'Estadísticas',           icon: 'bi bi-bar-chart',          grupo: 'General' },
        EXPEDIENTES:   { key: 'expedientes',  label: 'Expedientes Anteriores', icon: 'bi bi-archive',            grupo: 'Histórico' },
    };

    const menuBase = menuPorRol[user?.rol] || [];
    const keysBase = new Set(menuBase.filter(i => !i.separator).map(i => i.key));

    const extrasOrdenados = (user?.modulosExtra || [])
        .filter(e => e.puedeVer)
        .map(e => MODULO_EXTRA_CONFIG[e.modulo])
        .filter(Boolean)
        .filter(cfg => !keysBase.has(cfg.key));

    // Agrupar extras por grupo e insertarlos en la posición correcta del menú base
    const menuItems = (() => {
        if (extrasOrdenados.length === 0) return menuBase;
        const result = [...menuBase];
        const porGrupo = {};
        extrasOrdenados.forEach(cfg => {
            if (!porGrupo[cfg.grupo]) porGrupo[cfg.grupo] = [];
            porGrupo[cfg.grupo].push({ key: cfg.key, label: cfg.label, icon: cfg.icon });
        });
        // Insertar cada grupo en su lugar correcto
        Object.entries(porGrupo).forEach(([grupo, items]) => {
            // Buscar si ya existe el separador de este grupo en el resultado
            const sepIdx = result.findIndex(i => i.separator && i.label === grupo);
            if (sepIdx !== -1) {
                // Encontrar el último ítem de esa sección (antes del siguiente separador)
                let insertIdx = sepIdx + 1;
                while (insertIdx < result.length && !result[insertIdx].separator) {
                    insertIdx++;
                }
                // Insertar los ítems extra justo antes del siguiente separador (o al final de la sección)
                result.splice(insertIdx, 0, ...items);
            } else {
                // El grupo no existe — añadir separador e ítems al final
                result.push({ separator: true, label: grupo });
                items.forEach(item => result.push(item));
            }
        });
        return result;
    })();

    const renderContent = () => {
    switch (activeMenu) {
        case 'historico': return <Historico />;
        case 'entrevista': return <EntrevistaEncuadre
            onNueva={() => {}}
            onVer={() => {}}
            resetKey={moduloResetKey['entrevista'] || 0}
        />;
        case 'imputados': return <Imputados onNavigarEntrevista={(imp) => {
            // Pasa datos del imputado a EntrevistaEncuadre vía localStorage para pre-llenar el formulario
            localStorage.setItem('entrevistaPreset', JSON.stringify({ causaPenal: imp.causaPenal, nombre: imp.nombreCompleto }));
            navegarA('entrevista');
        }} />;
        case 'evaluacion': return <EvaluacionRiesgos resetKey={moduloResetKey['evaluacion'] || 0} />;
        case 'medidas':    return <SeguimientoCasos resetKey={moduloResetKey['medidas'] || 0} />;
        case 'supervision': return <Supervision />;
        case 'graficas': return <Estadisticas />;
        case 'usuarios': return <GestionUsuarios />;
        case 'bitacora':  return <Bitacora />;
        case 'consultas':   return <ConsultaRegistros resetKey={moduloResetKey['consultas'] || 0} />;
        case 'suspension':  return <SuspensionCondicional resetKey={moduloResetKey['suspension'] || 0} />;
        case 'reporte':          return <ReporteDiario />;
        case 'correspondencia':  return <Correspondencia resetKey={moduloResetKey['correspondencia'] || 0} />;
        case 'control-oficios':  return <ControlOficios resetKey={moduloResetKey['control-oficios'] || 0} />;
        case 'expedientes':      return <ExpedientesAnteriores />;
        case 'mensajes':         return <MensajesAdmin defaultTab={chatNoLeidos > 0 ? 'chat' : 'mensajes'} />;
        case 'comunicados':      return <MensajesPersonal defaultTab={chatNoLeidos > 0 ? 'chat' : 'comunicados'} />;
        case 'perfil':           return <Perfil />;
        default: {
            // Redirigir a la primera sección disponible fuera del render
            const primerKey = menuItems.find(i => !i.separator)?.key || 'imputados';
            setTimeout(() => navegarA(primerKey), 0);
            return null;
        }
    }
};

    return (
    <>
        {/* ── Modal mensajes del admin al personal ── */}
        <MensajeAdminModal bloqueado={alertaCorrPend !== null} />

        {/* ── Modal alerta: pendientes de correspondencia ── */}
        {alertaCorrPend !== null && (
            <div className="alerta-corr-overlay">
                <div className="alerta-corr-modal" onClick={e => e.stopPropagation()}>
                    <div className="alerta-corr-header">
                        <div className="alerta-corr-icon">
                            <i className="bi bi-envelope-exclamation-fill" />
                        </div>
                        <div>
                            <h3 className="alerta-corr-titulo">Tienes oficios pendientes</h3>
                            <p className="alerta-corr-subtitulo">Correspondencia asignada sin atender</p>
                        </div>
                    </div>
                    {!alertaEsInicial.current && (
                        <button className="alerta-corr-btn-x" onClick={() => setAlertaCorrPend(null)} title="Cerrar">
                            <i className="bi bi-x-lg" />
                        </button>
                    )}
                    <div className="alerta-corr-body">
                        <span className="alerta-corr-num">{alertaCorrPend}</span>
                        <p className="alerta-corr-msg">
                            {alertaCorrPend === 1
                                ? 'oficio asignado pendiente de atender.'
                                : 'oficios asignados pendientes de atender.'}
                        </p>
                    </div>
                    <div className="alerta-corr-footer">
                        <button className="alerta-corr-btn-ir" onClick={() => { setAlertaCorrPend(null); setActiveMenu('correspondencia'); }}>
                            <i className="bi bi-envelope-paper" /> Ir a Correspondencia
                        </button>
                    </div>
                </div>
            </div>
        )}

        {/* Modal confirmación cambio de módulo con formulario activo */}
        {guardConfirm && (
            <div className="guard-overlay">
                <div className="guard-modal">
                    <div className="guard-badge">
                        <div className="guard-badge-ring">
                            <i className="bi bi-file-earmark-x" />
                        </div>
                    </div>
                    <div className="guard-body">
                        <h3 className="guard-title">Cambios sin guardar</h3>
                        <p className="guard-msg">Si cambias de módulo ahora, <strong>perderás todo el progreso</strong> capturado en el formulario actual.</p>
                    </div>
                    <div className="guard-actions">
                        <button className="guard-btn-cancel" onClick={() => setGuardConfirm(null)}>
                            <i className="bi bi-pencil" /> Seguir editando
                        </button>
                        <button className="guard-btn-confirm" onClick={confirmarNavegacion}>
                            <i className="bi bi-box-arrow-right" /> Salir sin guardar
                        </button>
                    </div>
                </div>
            </div>
        )}
        {user?.primerLogin && (
            <PrimerLogin onCompletado={() => {
                const updatedUser = { ...user, primerLogin: false };
                login(updatedUser, localStorage.getItem('token'));
            }} />
        )}
        <div className="dashboard-wrapper">
            {/* Overlay para cerrar sidebar en móvil */}
            {sidebarOpen && (
                <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />
            )}
            <aside className={`sidebar${sidebarOpen ? ' sidebar-open' : ''}`}>
                <div className="sidebar-logo">
                    <img src={logoMorelos} alt="Morelos" />
                </div>

                <nav className={`sidebar-nav${!menuItems.some(i => i.separator) ? ' sidebar-nav-pocos' : menuItems.filter(i => !i.separator).length >= 7 ? ' sidebar-nav-lleno' : ''}`}>
                    {menuItems.map((item, idx) =>
                        item.separator ? (
                            <div key={`sep-${idx}`} className="sidebar-separator">
                                <span>{item.label}</span>
                            </div>
                        ) : (
                            <button
                                key={item.key}
                                className={`sidebar-item ${activeMenu === item.key ? 'active' : ''}`}
                                onClick={() => navegarA(item.key)}
                            >
                                <i className={item.icon}></i>
                                <span style={{ flex: 1 }}>{item.label}</span>
                                {(item.key === 'mensajes' || item.key === 'comunicados') && chatNoLeidos > 0 && (
                                    <span className="sidebar-badge">{chatNoLeidos > 99 ? '99+' : chatNoLeidos}</span>
                                )}
                                {item.key === 'correspondencia' && corrPendientes > 0 && (
                                    <span className="sidebar-badge">{corrPendientes > 99 ? '99+' : corrPendientes}</span>
                                )}
                                {item.key === 'control-oficios' && oficiosPendientes > 0 && (
                                    <span className="sidebar-badge">{oficiosPendientes > 99 ? '99+' : oficiosPendientes}</span>
                                )}
                                {item.key === 'imputados' && expedientesPendientes > 0 && (
                                    <span className="sidebar-badge" style={{ background: '#f59e0b' }}>{expedientesPendientes > 99 ? '99+' : expedientesPendientes}</span>
                                )}
                            </button>
                        )
                    )}
                </nav>

                <div className="sidebar-footer">
                    <div
                        className={`sidebar-user${activeMenu === 'perfil' ? ' active' : ''}`}
                        onClick={() => navegarA('perfil')}
                        title="Ver perfil"
                    >
                        {avatarSrc
                            ? <img src={avatarSrc} alt="avatar" className="sidebar-avatar sidebar-avatar-img" />
                            : <div className="sidebar-avatar">{getInitials()}</div>
                        }
                        <div className="sidebar-user-info">
                            <span className="sidebar-user-name">{nombreSidebar}</span>
                            <span className="sidebar-user-role">{user?.rol}</span>
                        </div>
                        <i className="bi bi-chevron-right sidebar-user-arrow" />
                    </div>
                    <button className="sidebar-logout" onClick={handleLogout}>
                        <i className="bi bi-box-arrow-right"></i> Cerrar Sesión
                    </button>
                </div>
            </aside>

            <div className="dashboard-main">
                <div className="dashboard-top-bar">
                    <img src={footerVerde} alt="" className="dashboard-top-verde" />
                    <div className="dashboard-header">
                        <button
                            className="hamburger-btn"
                            onClick={() => setSidebarOpen(prev => !prev)}
                            aria-label="Abrir menú"
                        >
                            <i className="bi bi-list"></i>
                        </button>
                        <h1>Dirección de la Unidad de Medidas Cautelares y Salidas Alternas para Adultos</h1>
                    </div>
                </div>

                <div className="dashboard-content">
                    <p className="dashboard-section-label">
                        {activeMenu === 'perfil'
                            ? 'PERFIL'
                            : menuItems.find(i => i.key === activeMenu)?.label?.toUpperCase()}
                    </p>
                    {renderContent()}
                </div>

                <div className="dashboard-bottom">
                    <img src={footerDorado} alt="" className="dashboard-footer-dorado" />
                </div>
            </div>
        </div>
    </>
    );
};

export default Dashboard;