/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Подробное интерактивное руководство пользователя («Инструкция по работе с приложением»).
 * Открывается при запуске приложения (если не скрыто) и доступно в любой момент из меню.
 */

import React, { useState, useEffect } from 'react';
import {
  X,
  BookOpen,
  Sparkles,
  Layers,
  Compass,
  FileSpreadsheet,
  FileText,
  Sliders,
  CheckCircle2,
  Lock,
  Unlock,
  ArrowRight,
  Droplets,
  HelpCircle,
  Thermometer,
  Wind,
  Building2,
  AlertCircle,
  MapPin,
  FolderOpen,
  Save,
  HardDrive,
  Download,
  Crown,
  Image as ImageIcon,
  Ruler,
} from 'lucide-react';

import {
  CreatorContactInfo,
  getSafeTelegramUrl,
  sanitizeCreatorContact,
} from '../logic/creatorSettings';

const FALLBACK_CREATOR_CONTACT: CreatorContactInfo = {
  fullName: 'Синькевич Владислав Андреевич',
  shortName: 'Синькевич В. А.',
  groupName: '11004224',
  telegram: '@w_e_r_t_y_1',
  university: 'Белорусский национальный технический университет',
};

interface InstructionModalProps {
  isOpen: boolean;
  onClose: () => void;
  creatorInfo?: CreatorContactInfo;
}

type GuideSectionId =
  | 'start'
  | 'after_calc'
  | 'climate'
  | 'sections'
  | 'overrides'
  | 'autocad'
  | 'projects'
  | 'export'
  | 'faq';

interface GuideSection {
  id: GuideSectionId;
  title: string;
  shortTitle: string;
  icon: React.ElementType;
  badge?: string;
}

const SECTIONS: GuideSection[] = [
  {
    id: 'start',
    title: 'Быстрый старт и типы ключей доступа',
    shortTitle: 'Быстрый старт',
    icon: Sparkles,
    badge: 'Старт',
  },
  {
    id: 'after_calc',
    title: 'Какие параметры можно менять ПОСЛЕ расчёта',
    shortTitle: 'После расчёта',
    icon: Unlock,
    badge: 'Важно',
  },
  {
    id: 'climate',
    title: 'Климат, микроклимат и условия эксплуатации А/Б',
    shortTitle: 'Климат и А/Б',
    icon: Thermometer,
  },
  {
    id: 'sections',
    title: 'Разделы курсовой работы (1–5 по порядку отчёта)',
    shortTitle: 'Разделы 1–5',
    icon: Layers,
  },
  {
    id: 'overrides',
    title: 'Как изменить ЛЮБОЙ параметр расчёта (полный справочник)',
    shortTitle: 'Все параметры',
    icon: Sliders,
    badge: 'Подробно',
  },
  {
    id: 'autocad',
    title: 'Чертежи, галерея и экспорт .DWG для AutoCAD 2024',
    shortTitle: 'AutoCAD .DWG',
    icon: Compass,
    badge: 'DWG 2024',
  },
  {
    id: 'projects',
    title: 'Сохранение проектов, подвал и база IndexedDB',
    shortTitle: 'База проектов',
    icon: FolderOpen,
  },
  {
    id: 'export',
    title: 'Экспорт отчётов: Word, PDF, рисунки, DWG и Excel',
    shortTitle: 'Экспорт и отчёты',
    icon: FileText,
  },
  {
    id: 'faq',
    title: 'Частые вопросы, защита и контакты автора',
    shortTitle: 'Вопросы и автор',
    icon: HelpCircle,
  },
];

export const InstructionModal: React.FC<InstructionModalProps> = ({
  isOpen,
  onClose,
  creatorInfo,
}) => {
  const contact = creatorInfo ? sanitizeCreatorContact(creatorInfo) : FALLBACK_CREATOR_CONTACT;
  const telegramUrl = getSafeTelegramUrl(contact.telegram);
  const [activeSection, setActiveSection] = useState<GuideSectionId>('start');
  const contentRef = React.useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (contentRef.current) {
      contentRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [activeSection]);

  const [dontShowAgain, setDontShowAgain] = useState<boolean>(() => {
    try {
      return localStorage.getItem('hide_instructions_on_startup') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const handleToggleDontShow = (checked: boolean) => {
    setDontShowAgain(checked);
    try {
      if (checked) {
        localStorage.setItem('hide_instructions_on_startup', 'true');
      } else {
        localStorage.removeItem('hide_instructions_on_startup');
      }
    } catch {
      // ignore storage errors
    }
  };

  if (!isOpen) return null;

  const currentIndex = SECTIONS.findIndex((s) => s.id === activeSection);
  const currentMeta = SECTIONS[currentIndex] ?? SECTIONS[0];
  const prevSection = currentIndex > 0 ? SECTIONS[currentIndex - 1] : null;
  const nextSection = currentIndex < SECTIONS.length - 1 ? SECTIONS[currentIndex + 1] : null;

  return (
    <div
      data-testid="instruction-modal"
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 print:hidden"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl max-h-[94vh] bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Шапка */}
        <header className="px-4 sm:px-6 py-4 bg-gradient-to-r from-blue-950/80 via-slate-900 to-cyan-950/60 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5 text-blue-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-white truncate">
                Полное руководство пользователя «Теплофизика-Калькулятор»
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-300 truncate">
                СП 2.04.01-2020 · СН 2.04.02-2020 · Методика А. С. Шибеко (БНТУ) · AutoCAD 2024 (.dwg)
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="instruction-modal-close"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 border border-transparent hover:border-slate-700 transition cursor-pointer shrink-0"
            aria-label="Закрыть инструкцию"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Тело: левое меню + прокручиваемый контент */}
        <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
          {/* Боковая навигация */}
          <nav className="md:w-64 shrink-0 bg-slate-950/70 border-b md:border-b-0 md:border-r border-slate-800 p-2.5 overflow-x-auto md:overflow-y-auto flex md:flex-col gap-1.5">
            {SECTIONS.map((sec) => {
              const Icon = sec.icon;
              const isActive = sec.id === activeSection;
              return (
                <button
                  key={sec.id}
                  type="button"
                  data-testid={`instruction-nav-${sec.id}`}
                  onClick={() => setActiveSection(sec.id)}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-left text-xs font-medium transition cursor-pointer shrink-0 md:shrink md:w-full border ${
                    isActive
                      ? 'bg-blue-600/20 text-white border-blue-500/60 shadow-sm'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900 border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-blue-400' : 'text-slate-500'
                      }`}
                    />
                    <span className="truncate">{sec.shortTitle}</span>
                  </span>
                  {sec.badge && (
                    <span
                      className={`hidden md:inline-block px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide shrink-0 ${
                        sec.id === 'after_calc'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : sec.id === 'autocad'
                            ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                            : isActive
                              ? 'bg-blue-500/30 text-blue-200'
                              : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {sec.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Правая область контента */}
          <main
            ref={contentRef}
            className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 text-xs sm:text-[13px] text-slate-300 leading-relaxed"
          >
            <div className="border-b border-slate-800 pb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                {React.createElement(currentMeta.icon, { className: 'w-5 h-5 text-cyan-400 shrink-0' })}
                <span>{currentMeta.title}</span>
              </h3>
              <span className="text-[11px] font-mono text-slate-500">
                Раздел {currentIndex + 1} из {SECTIONS.length}
              </span>
            </div>

            {/* ================= 1. БЫСТРЫЙ СТАРТ ================= */}
            {activeSection === 'start' && (
              <div className="space-y-6" data-testid="instruction-content-start">
                <p className="text-slate-300">
                  Приложение полностью автоматизирует курсовой проект по строительной теплофизике
                  (БНТУ, методическое пособие А. С. Шибеко,{' '}
                  <strong className="text-white">СП 2.04.01-2020</strong> и{' '}
                  <strong className="text-white">СН 2.04.02-2020</strong>): от расшифровки шифра и
                  расчёта теплового баланса подвала до готовой пояснительной записки Word (.docx),
                  векторных чертежей и файлов <strong className="text-cyan-300">.dwg для AutoCAD 2024</strong>.
                </p>

                {/* Подсказка: инструкция всегда доступна в боковом меню */}
                <div
                  data-testid="instruction-sidemenu-notice"
                  className="p-3.5 rounded-xl bg-blue-950/40 border border-blue-500/40 flex items-start gap-2.5 text-xs"
                >
                  <BookOpen className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                  <p className="text-blue-100/90">
                    <strong className="text-white">Инструкция всегда под рукой:</strong> даже если вы
                    закроете это окно или отключите автопоказ при запуске, её в любой момент можно
                    открыть повторно в боковом меню:{' '}
                    <strong className="text-cyan-300">«Меню» ☰ → «Инструкция пользователя»</strong>.
                  </p>
                </div>

                {/* Важное предупреждение перед нажатием «Рассчитать» */}
                <div
                  data-testid="instruction-precalc-warning"
                  className="p-4 rounded-xl bg-amber-950/40 border border-amber-500/50 space-y-2"
                >
                  <div className="flex items-center gap-2 text-amber-300 font-bold text-sm">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>Проверьте данные ПЕРЕД нажатием кнопки «Рассчитать»!</span>
                  </div>
                  <p className="text-amber-100/90 text-xs">
                    По обычным ключам (<strong className="text-white">«Шифр»</strong> и{' '}
                    <strong className="text-white">«Подвал»</strong>) вы можете свободно подбирать
                    данные в черновике сколько угодно раз. После нажатия{' '}
                    <strong className="text-white">«Рассчитать»</strong> сам шифр и базовая
                    геометрия подвала фиксируются за вашим ключом.{' '}
                    <strong className="text-rose-300">
                      Послойный состав конструкций изменять нельзя
                    </strong>{' '}
                    (он жёстко задан шифром задания). При этом{' '}
                    <strong className="text-emerald-300">
                      условия эксплуатации (А/Б), толщина утеплителя δут, пароизоляция, плитка в
                      бассейне, коэффициенты α, длины труб и данные студента остаются открытыми для
                      редактирования!
                    </strong>{' '}
                    Если нужно поправить зафиксированный параметр, отправьте{' '}
                    <strong className="text-white">«Запрос на изменение»</strong> администратору из
                    бокового меню ☰. Полный список см. во вкладке{' '}
                    <button
                      type="button"
                      onClick={() => setActiveSection('after_calc')}
                      className="text-cyan-300 underline hover:text-cyan-200 cursor-pointer font-semibold"
                    >
                      «После расчёта»
                    </button>
                    .
                  </p>
                </div>

                {/* Типы ключей доступа */}
                <div className="space-y-2.5">
                  <h4 className="text-sm font-bold text-white flex items-center gap-2">
                    <Lock className="w-4 h-4 text-blue-400" />
                    <span>Типы лицензий и режимы работы</span>
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div className="p-3.5 rounded-xl bg-slate-950/70 border border-blue-800/50 space-y-1.5">
                      <div className="font-bold text-blue-300">1. Ключ «Шифр»</div>
                      <p className="text-slate-400">
                        Открывает ввод собственного шифра задания, расчёт разделов{' '}
                        <strong className="text-slate-200">1–4</strong> (Исходные данные, Стена,
                        Покрытие, Окна), редактор «Параметры», графики и экспорт{' '}
                        <strong className="text-cyan-300">.dwg</strong>. После нажатия «Рассчитать»
                        фиксирует шифр (рабочие параметры остаются открытыми).
                      </p>
                    </div>
                    <div className="p-3.5 rounded-xl bg-slate-950/70 border border-teal-800/50 space-y-1.5">
                      <div className="font-bold text-teal-300">2. Ключ «Подвал»</div>
                      <p className="text-slate-400">
                        Открывает раздел <strong className="text-slate-200">5 (Подвал / ПТП)</strong>:
                        приведённый план <span className="font-mono">L×B</span>, отметки{' '}
                        <span className="font-mono">h₁…h₄</span>, 4 зоны пола, трубы и баланс{' '}
                        <span className="font-mono">tп</span>. Вместе с ключом «Шифр» автоматически
                        открывает <strong className="text-indigo-300">Word (.docx) без пароля</strong>.
                      </p>
                    </div>
                    <div className="p-3.5 rounded-xl bg-amber-950/25 border border-amber-500/50 space-y-1.5">
                      <div className="font-bold text-amber-300 flex items-center gap-1.5">
                        <Crown className="w-3.5 h-3.5" />
                        <span>3. Мастер-лицензия</span>
                      </div>
                      <p className="text-amber-100/80">
                        <strong className="text-white">Никаких ограничений:</strong> многократное
                        изменение шифра и подвала без фиксации, мгновенный Word (.docx) без пароля и{' '}
                        <strong className="text-emerald-300">эксклюзивный экспорт в Excel (.xlsx, 16 листов)</strong>.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Расшифровка шифра */}
                <div className="space-y-2.5">
                  <h4 className="text-sm font-bold text-white flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-cyan-400" />
                    <span>Формат шифра задания (8 компонентов)</span>
                  </h4>
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-cyan-300 overflow-x-auto">
                    Пример: ЖЗ – Г1 – 5 – С2 – П13 – ПТП7 – У4 – О28
                  </div>
                  <div className="overflow-x-auto rounded-xl border border-slate-800">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-950 text-slate-400 border-b border-slate-800">
                          <th className="py-2 px-3">Код</th>
                          <th className="py-2 px-3">Значение</th>
                          <th className="py-2 px-3">Допустимые варианты</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        <tr>
                          <td className="py-1.5 px-3 font-mono text-white font-semibold">ЖЗ / ПЗ / Бассейн</td>
                          <td className="py-1.5 px-3">Тип здания (микроклимат и Rнорм)</td>
                          <td className="py-1.5 px-3 text-slate-400">Жилое, Детсад, Школа, Больница, Офис, Магазин, Спортзал, Бассейн, Производств. и др.</td>
                        </tr>
                        <tr>
                          <td className="py-1.5 px-3 font-mono text-white font-semibold">Г1…Г10</td>
                          <td className="py-1.5 px-3">Город строительства (климат РБ)</td>
                          <td className="py-1.5 px-3 text-slate-400">Все города и метеостанции по СН 2.04.02-2020 (с поиском по названию)</td>
                        </tr>
                        <tr>
                          <td className="py-1.5 px-3 font-mono text-white font-semibold">5</td>
                          <td className="py-1.5 px-3">Число этажей здания N</td>
                          <td className="py-1.5 px-3 text-slate-400">Любое целое (влияет на высоту H и воздухопроницаемость окон)</td>
                        </tr>
                        <tr>
                          <td className="py-1.5 px-3 font-mono text-white font-semibold">С1…С30</td>
                          <td className="py-1.5 px-3">Конструкция наружной стены</td>
                          <td className="py-1.5 px-3 text-slate-400">30 типовых схем по рис. 1.1 Шибеко</td>
                        </tr>
                        <tr>
                          <td className="py-1.5 px-3 font-mono text-white font-semibold">П1…П30</td>
                          <td className="py-1.5 px-3">Покрытие / чердачное перекрытие</td>
                          <td className="py-1.5 px-3 text-slate-400">30 вариантов (вкл. многопустотные ж/б плиты)</td>
                        </tr>
                        <tr>
                          <td className="py-1.5 px-3 font-mono text-white font-semibold">ПТП1…ПТП20</td>
                          <td className="py-1.5 px-3">Перекрытие над техподпольем</td>
                          <td className="py-1.5 px-3 text-slate-400">20 вариантов (для бассейна линолеум заменяется на плитку 12 мм)</td>
                        </tr>
                        <tr>
                          <td className="py-1.5 px-3 font-mono text-white font-semibold">У1…У16</td>
                          <td className="py-1.5 px-3">Марка основного утеплителя</td>
                          <td className="py-1.5 px-3 text-slate-400">Минвата, ППС, ЭППС, ППУ и др. (с λА, λБ, μ)</td>
                        </tr>
                        <tr>
                          <td className="py-1.5 px-3 font-mono text-white font-semibold">О1…О44</td>
                          <td className="py-1.5 px-3">Оконный блок</td>
                          <td className="py-1.5 px-3 text-slate-400">44 типовых блока (Вариант I — 2 створки, Вариант II — глухая + створка)</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* 6 шагов работы */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                  {[
                    ['1', 'Введите ключ доступа', 'В меню ☰ → «Управление ключами доступа» активируйте ключ «Шифр», «Подвал» или мастер-лицензию.'],
                    ['2', 'Задайте шифр и климат', 'На вкладке «1. Шифр» вставьте строку шифра или выберите компоненты из списков, заполните ФИО и группу (изначально поля пустые).'],
                    ['3', 'Нажмите «Рассчитать»', 'Проверьте климат города и тип здания, затем нажмите «Рассчитать». Программа мгновенно посчитает все конструкции.'],
                    ['4', 'Подберите δут и ПИ', 'На вкладках «2. Стена», «3. Покрытие» и «5. Подвал» отрегулируйте толщину утеплителя и при необходимости добавьте пароизоляцию.'],
                    ['5', 'Задайте план подвала', 'На вкладке «5. Подвал» введите L, B, Fпол, Hпод, h₁…h₄, активные наружные стены и инженерные сети → «Рассчитать подвал».'],
                    ['6', 'Скачайте отчёт и DWG', 'Выгрузите Word (.docx), PDF, отдельные чертежи (вкладка «Графики») и готовый .dwg для AutoCAD 2024 (вкладка «AutoCAD»).'],
                  ].map(([n, title, desc]) => (
                    <div key={n} className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                      <div className="flex items-center gap-2 font-bold text-white">
                        <span className="w-5 h-5 rounded-full bg-blue-600 text-[11px] flex items-center justify-center shrink-0">
                          {n}
                        </span>
                        <span>{title}</span>
                      </div>
                      <p className="text-slate-400">{desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ================= 2. ЧТО МОЖНО МЕНЯТЬ ПОСЛЕ РАСЧЁТА ================= */}
            {activeSection === 'after_calc' && (
              <div className="space-y-5" data-testid="instruction-content-after_calc">
                <p className="text-slate-300">
                  После нажатия кнопки <strong className="text-white">«Рассчитать»</strong> (и
                  фиксации ключа) вам <strong className="text-emerald-300">НЕ нужно</strong> просить
                  сброс ключа, если преподаватель попросил поменять условия эксплуатации, толщину
                  утеплителя, пароизоляцию, плитку в бассейне, коэффициенты теплоотдачи или длины
                  труб — все рабочие параметры остаются открытыми и автоматически сохраняются в
                  облако/ключ.
                </p>

                {/* Разрешено по ключу Шифр */}
                <div className="rounded-xl border border-emerald-600/40 bg-emerald-950/20 overflow-hidden">
                  <div className="px-4 py-2.5 bg-emerald-950/60 border-b border-emerald-700/40 flex items-center gap-2 font-bold text-emerald-300 text-sm">
                    <Unlock className="w-4 h-4" />
                    <span>Можно менять ПОСЛЕ расчёта — ключ «Шифр» (разделы 1–4)</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-950/70 text-slate-400 border-b border-slate-800">
                          <th className="py-2 px-3">Параметр</th>
                          <th className="py-2 px-3">Где находится в интерфейсе</th>
                          <th className="py-2 px-3">Что пересчитывается</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        <tr className="bg-emerald-950/25">
                          <td className="py-2 px-3 font-semibold text-emerald-200">
                            Условия эксплуатации (Авто / А / Б) и ПТП (Авто / А / Б)
                          </td>
                          <td className="py-2 px-3">
                            Вкладка «1. Шифр» (блок влажностного режима и карточка «Условия ПТП») + редактор «Параметры»
                          </td>
                          <td className="py-2 px-3 text-slate-300">
                            Мгновенно переключает <span className="font-mono">λА ↔ λБ</span> для всех материалов, <span className="font-mono">Rт</span>, <span className="font-mono">δут</span>, графики и отчёт
                          </td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3 font-semibold text-white">ФИО студента и номер группы</td>
                          <td className="py-2 px-3">Вкладка «1. Шифр» (блок данных студента)</td>
                          <td className="py-2 px-3 text-slate-300">Титульный лист, штампы ЕСКД, Word, PDF</td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3 font-semibold text-white">Толщина утеплителя δут (мм)</td>
                          <td className="py-2 px-3">Вкладки «2. Стена», «3. Покрытие», «Параметры»</td>
                          <td className="py-2 px-3 text-slate-300"><span className="font-mono">Rт</span>, <span className="font-mono">tв.п</span>, <span className="font-mono">t(x), E(x), e(x)</span>, чертежи, AutoCAD</td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3 font-semibold text-white">Коэффициенты λ и μ основного утеплителя</td>
                          <td className="py-2 px-3">Редактор «Параметры» (☰ → «Параметры» или кнопка на вкладке)</td>
                          <td className="py-2 px-3 text-slate-300">Теплопроводность и паропроницаемость утеплителя (послойный состав не редактируется)</td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3 font-semibold text-white">Пароизоляция (добавить / убрать / ручной Rп или μ)</td>
                          <td className="py-2 px-3">Вкладки «2. Стена», «3. Покрытие» (блок пароизоляции) и «Параметры»</td>
                          <td className="py-2 px-3 text-slate-300">Влажностный режим, <span className="font-mono">ΣRп</span>, устранение зоны конденсации</td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3 font-semibold text-white">Коэффициенты αв, αн, n, Δtн, Rнорм, r (коэф. однородности)</td>
                          <td className="py-2 px-3">Редактор «Параметры» → «Нормативы и α»</td>
                          <td className="py-2 px-3 text-slate-300">Все формулы сопротивления теплопередаче и нормируемые пределы</td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3 font-semibold text-white">Округление t(x) до 0,1 °C и μвозд прослойки</td>
                          <td className="py-2 px-3">Редактор «Параметры» → «Влажностный режим»</td>
                          <td className="py-2 px-3 text-slate-300">Таблицы <span className="font-mono">t, E, e</span>, графики и подписи в Word/DWG</td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3 font-semibold text-white">Геометрия пустотной плиты (h, d, шаг b)</td>
                          <td className="py-2 px-3">Вкладка «3. Покрытие» и «Параметры»</td>
                          <td className="py-2 px-3 text-slate-300">Квадрат <span className="font-mono">a</span>, ребро <span className="font-mono">b₁</span>, <span className="font-mono">Rпл</span>, Рис. 3.1 и 3.2</td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3 font-semibold text-white">Окна (воздухопроницаемость): Hэт, hцок, чердак, местность A/B/C, cн−cп, d</td>
                          <td className="py-2 px-3">Вкладка «4. Окна» (панель параметров здания) и «Параметры»</td>
                          <td className="py-2 px-3 text-slate-300"><span className="font-mono">H</span>, <span className="font-mono">H/d</span>, <span className="font-mono">Δpᵢ</span> по этажам, <span className="font-mono">Gн</span>, класс окна, Рис. 4.2</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Разрешено по ключу Подвал */}
                <div className="rounded-xl border border-teal-600/40 bg-teal-950/20 overflow-hidden">
                  <div className="px-4 py-2.5 bg-teal-950/60 border-b border-teal-700/40 flex items-center gap-2 font-bold text-teal-300 text-sm">
                    <Unlock className="w-4 h-4" />
                    <span>Можно менять ПОСЛЕ расчёта — ключ «Подвал» (раздел 5, ПТП)</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-950/70 text-slate-400 border-b border-slate-800">
                          <th className="py-2 px-3">Параметр</th>
                          <th className="py-2 px-3">Где находится</th>
                          <th className="py-2 px-3">Примечание</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        <tr className="bg-teal-950/25">
                          <td className="py-2 px-3 font-semibold text-teal-200">
                            Условия эксплуатации ПТП (Авто / А / Б)
                          </td>
                          <td className="py-2 px-3">Вкладка «1. Шифр» и вкладка «5. Подвал»</td>
                          <td className="py-2 px-3 text-slate-300">Примечание 5.2 СП 2.04.01-2020 (сухой/норм. → А, влажн./мокрый → Б)</td>
                        </tr>
                        <tr className="bg-cyan-950/25">
                          <td className="py-2 px-3 font-semibold text-cyan-200">
                            Замена линолеума на керамическую плитку в бассейне
                          </td>
                          <td className="py-2 px-3">Вкладка «5. Подвал» (блок чистого пола ПТП)</td>
                          <td className="py-2 px-3 text-slate-300">
                            По умолчанию для бассейна: <span className="font-mono text-white">δ = 12 мм, λ = 0,81 Вт/(м·°С), μ = 0,012 мг/(м·ч·Па)</span>. Все 3 числа и сам переключатель можно менять после расчёта!
                          </td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3 font-semibold text-white">Толщина δут и λут утеплителя ПТП</td>
                          <td className="py-2 px-3">Вкладка «5. Подвал» → конструкция ПТП</td>
                          <td className="py-2 px-3 text-slate-300">Включая шаг подбора и ручную фиксацию толщины</td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3 font-semibold text-white">Пароизоляция ПТП</td>
                          <td className="py-2 px-3">Вкладка «5. Подвал» → влажностный режим</td>
                          <td className="py-2 px-3 text-slate-300">Выбор материала, добавление/удаление, ручной <span className="font-mono">Rп</span></td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3 font-semibold text-white">Коэффициенты αп (11 / 17), αв.цок (8,7), αн.цок (23)</td>
                          <td className="py-2 px-3">Вкладка «5. Подвал» и «Параметры»</td>
                          <td className="py-2 px-3 text-slate-300">11 — гладкое перекрытие, 17 — ребристое (не 23!)</td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3 font-semibold text-white">Rцок, h₁.ст (начало 1-й зоны), tп.мин, Rmin.пер, RПТП, φп</td>
                          <td className="py-2 px-3">Вкладка «5. Подвал» → тепловой баланс</td>
                          <td className="py-2 px-3 text-slate-300">Мгновенно пересчитывает уравнение теплового баланса и <span className="font-mono">tп</span></td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3 font-semibold text-white">Длины контуров труб lобщ и схема (подача / подача+обратка)</td>
                          <td className="py-2 px-3">Вкладка «5. Подвал» → инженерные сети</td>
                          <td className="py-2 px-3 text-slate-300">Меняет теплопоступления <span className="font-mono">Qтр</span> в техподполье</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Что фиксируется и что нельзя изменять */}
                <div
                  data-testid="instruction-locked-list"
                  className="rounded-xl border border-rose-700/40 bg-rose-950/20 p-4 space-y-2 text-xs"
                >
                  <div className="flex items-center gap-2 font-bold text-rose-300 text-sm">
                    <Lock className="w-4 h-4" />
                    <span>Что НЕЛЬЗЯ изменять / фиксируется после нажатия «Рассчитать»</span>
                  </div>
                  <ul className="list-disc pl-5 space-y-1.5 text-slate-300">
                    <li>
                      <strong className="text-rose-200">Послойный состав конструкций (стена, покрытие, ПТП):</strong>{' '}
                      <strong className="text-white">изменять нельзя</strong> — перечень, порядок и
                      материалы слоёв жёстко определяются шифром задания и закрыты от редактирования
                      (доступны только администратору / по мастер-лицензии). Исключения: толщина
                      основного утеплителя <span className="font-mono">δут</span>, добавление/замена
                      пароизоляции и замена линолеума на плитку в бассейне.
                    </li>
                    <li>
                      <strong className="text-white">Ключ «Шифр»:</strong> сам шифр задания (тип
                      здания, город, этажность <span className="font-mono">N</span>, коды{' '}
                      <span className="font-mono">С / П / ПТП / У / О</span>), базовые климатические
                      температуры города и <span className="font-mono">tв / φв</span> на 1-й странице.
                    </li>
                    <li>
                      <strong className="text-white">Ключ «Подвал»:</strong> габариты плана{' '}
                      <span className="font-mono">L × B</span>, площадь{' '}
                      <span className="font-mono">Fпол</span>, высота{' '}
                      <span className="font-mono">Hпод</span>, отметки углов{' '}
                      <span className="font-mono">h₁…h₄</span>, выбор активных наружных стен,
                      диаметры, тип изоляции и температуры теплоносителя трубопроводов.
                    </li>
                    <li className="text-sky-200">
                      <strong className="text-sky-300">Нужно исправить зафиксированный параметр?</strong>{' '}
                      Откройте <strong className="text-white">«Меню» ☰ → «Запрос на изменение»</strong>{' '}
                      (или нажмите кнопку в окне ключей доступа), укажите что и на какое значение
                      поменять — администратор получит уведомление и внесёт правки по вашей лицензии.
                    </li>
                    <li className="text-amber-200">
                      <strong className="text-amber-300">Мастер-лицензия:</strong> НЕ фиксирует
                      ничего — все перечисленные поля можно менять повторно сколько угодно раз.
                    </li>
                  </ul>
                </div>
              </div>
            )}

            {/* ================= 3. КЛИМАТ И МИКРОКЛИМАТ ================= */}
            {activeSection === 'climate' && (
              <div className="space-y-5" data-testid="instruction-content-climate">
                <p>
                  Расчётные климатические параметры автоматически подгружаются из{' '}
                  <strong className="text-white">СН 2.04.02-2020</strong> («Строительная
                  климатология») по коду города (<span className="font-mono">Г1…Г10</span>), а
                  микроклимат помещений (<span className="font-mono">tв</span>,{' '}
                  <span className="font-mono">φв</span>) — по типу здания.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
                    <div className="font-bold text-cyan-300 flex items-center gap-1.5">
                      <MapPin className="w-4 h-4" />
                      <span>Наружный климат (СН 2.04.02-2020)</span>
                    </div>
                    <ul className="space-y-1 text-slate-300">
                      <li>• <span className="font-mono text-white">tх.5</span> — средняя t наиболее холодной пятидневки (обесп. 0,92)</li>
                      <li>• <span className="font-mono text-white">tх.с</span> — наиболее холодные сутки (обесп. 0,92 и 0,98)</li>
                      <li>• <span className="font-mono text-white">tн.от</span> — средняя t отопительного периода</li>
                      <li>• <span className="font-mono text-white">zот</span> — продолжительность отопительного периода, сут</li>
                      <li>• <span className="font-mono text-white">φн.от</span> — средняя относительная влажность отоп. периода, %</li>
                      <li>• <span className="font-mono text-white">vср</span> — средняя скорость ветра в зимний период, м/с</li>
                    </ul>
                    <p className="text-[11px] text-slate-400 pt-1">
                      <strong>Как изменить:</strong> на вкладке «1. Шифр» → раскройте блок
                      «Климатические параметры» (до нажатия «Рассчитать») и введите нужные числа.
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
                    <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                      <Droplets className="w-4 h-4" />
                      <span>Условия эксплуатации А / Б (табл. 5.1–5.2 СП)</span>
                    </div>
                    <p className="text-slate-300">
                      Территория Беларуси относится к <strong className="text-white">нормальной зоне влажности</strong>:
                    </p>
                    <ul className="space-y-1 text-slate-300">
                      <li>• <strong>Сухой режим</strong> → условия <span className="text-amber-300 font-bold">А (λА)</span></li>
                      <li>• <strong>Нормальный / Влажный / Мокрый</strong> → условия <span className="text-indigo-300 font-bold">Б (λБ)</span></li>
                      <li>• <strong>Для ПТП (прим. к табл. 5.2):</strong> при сухом и нормальном режимах принимаются условия <span className="text-teal-300 font-bold">А</span>, при влажном/мокром (например, бассейн) — <span className="text-indigo-300 font-bold">Б</span>.</li>
                    </ul>
                    <p className="text-[11px] text-emerald-300/90 pt-1">
                      <strong>Можно менять после расчёта!</strong> Кнопки «Авто по СП 2.04.01 / А / Б» и «Условия ПТП: Авто / А / Б» всегда разблокированы.
                    </p>
                  </div>
                </div>

                {/* Тепловая инерция D */}
                <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2 text-xs">
                  <div className="font-bold text-white">
                    Выбор расчётной температуры tн по тепловой инерции D (табл. 6.3 СП 2.04.01-2020)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 font-mono text-[11px]">
                    <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-rose-300 font-bold">D ≤ 1,5</div>
                      <div className="text-slate-400 font-sans">tн = tх.с (0,92 / 0,98)</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-amber-300 font-bold">1,5 &lt; D ≤ 4,0</div>
                      <div className="text-slate-400 font-sans">tн = 0,5·(tх.с + tх.5)</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-cyan-300 font-bold">4,0 &lt; D ≤ 7,0</div>
                      <div className="text-slate-400 font-sans">tн = tх.5 (0,92)</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-emerald-300 font-bold">D &gt; 7,0</div>
                      <div className="text-slate-400 font-sans">tн = tх.5 (массивные)</div>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    При необходимости режим расчётной температуры (<span className="font-mono">Авто</span> или ручное значение <span className="font-mono">tн</span>) переключается на 1-й вкладке или в «Параметрах».
                  </p>
                </div>
              </div>
            )}

            {/* ================= 4. РАЗДЕЛЫ 1–5 ================= */}
            {activeSection === 'sections' && (
              <div className="space-y-4" data-testid="instruction-content-sections">
                <p>
                  Порядок разделов в отчёте (HTML, PDF и Word) полностью соответствует эталонному
                  примеру курсовой работы БНТУ:
                </p>
                <div className="space-y-3 text-xs">
                  <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                    <div className="font-bold text-white text-sm">Раздел 1. Исходные данные (вкладка «1. Шифр»)</div>
                    <p className="text-slate-400">
                      Расшифровка шифра, выбор типа здания, города, расчётных температур <span className="font-mono">tх.5, tх.с, tн.от</span>, влажностного режима, условий эксплуатации (<strong className="text-emerald-300">А/Б — открыты всегда</strong>), <span className="font-mono">Eв, eв, tр</span> (табл. Е.1, линейная интерполяция) и ГСОП (<span className="font-mono">Dd</span>). Поля ФИО и группы изначально пустые — заполните их перед выгрузкой отчёта.
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                    <div className="font-bold text-white text-sm">Раздел 2. Теплотехнический расчёт наружной стены (С1–С30)</div>
                    <p className="text-slate-400">
                      Таблица характеристик слоёв, определение <span className="font-mono">Rт.н</span>, подбор требуемой и принятой толщины утеплителя <span className="font-mono">δут</span> (кратность 10 мм или ручной ввод), проверка <span className="font-mono">Rт ≥ Rт.н</span>, проверка конденсации на внутренней поверхности (<span className="font-mono">τв &gt; tр</span>), проверка тепловой инерции <span className="font-mono">D</span>, влажностный режим (<span className="font-mono">t, E, e</span> по плоскостям + середина утеплителя), автоматический/ручной подбор пароизоляции. Рисунки: <strong>Рис. 2.1</strong> (схема стены) и <strong>Рис. 2.2</strong> (график <span className="font-mono">t, E, e</span>).
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                    <div className="font-bold text-white text-sm">Раздел 3. Покрытие / чердачное перекрытие (П1–П30)</div>
                    <p className="text-slate-400">
                      Для многопустотных ж/б плит автоматически выполняется приведение круглых пустот диаметром <span className="font-mono">d</span> к эквивалентному квадрату <span className="font-mono">a = √(π·d²/4)</span>, расчёт сопротивления по ребру <span className="font-mono">R₁</span>, по пустоте <span className="font-mono">R₂</span> и приведённого <span className="font-mono">Rпл</span>. Влажностный режим строится по наиболее уязвимому сечению — <strong>через воздушную пустоту</strong>. Рисунки: <strong>Рис. 3.1</strong> (конструкция), <strong>Рис. 3.2</strong> (приведение пустоты), <strong>Рис. 3.3</strong> (график <span className="font-mono">t, E, e</span>).
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-950/70 border border-blue-800/40 space-y-1.5">
                    <div className="font-bold text-blue-300 text-sm flex items-center gap-2">
                      <Wind className="w-4 h-4" />
                      <span>Раздел 4. Светопрозрачные конструкции — Окна (О1–О44)</span>
                    </div>
                    <p className="text-slate-400">
                      Геометрическая разбивка оконного блока (Вариант I или II по рис. 6.1–6.2 Шибеко) на светопрозрачную (<span className="font-mono">Fсв</span>) и непрозрачную (<span className="font-mono">Fнепр</span>) части, расчёт <span className="font-mono">Rт.ок</span>, поэтажный расчёт перепада давлений <span className="font-mono">Δpᵢ</span> (гравитационный + ветровой напор), требуемого сопротивления воздухопроницанию <span className="font-mono">Rи.тр</span> и выбор класса окна. Рисунки: <strong>Рис. 4.1</strong> (окно) и <strong>Рис. 4.2</strong> (схема здания).
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-950/70 border border-teal-800/40 space-y-1.5">
                    <div className="font-bold text-teal-300 text-sm">
                      Раздел 5. Перекрытие над техподпольем / Подвал (5.1–5.5, ПТП1–ПТП20)
                    </div>
                    <p className="text-slate-400">
                      Полная структура по эталонному примеру: <strong>5.1</strong> Приведённый план <span className="font-mono">L × B</span> и цоколь; <strong>5.2</strong> Разбиение пола по грунту на 4 зоны (<span className="font-mono">w₁ = 2 − h₁.ст</span>, Прил. К.1); <strong>5.3</strong> Теплопоступления от инженерных сетей (отопление, ГВС, циркуляция, учёт схемы подача / подача+обратка); <strong>5.4</strong> Уравнение теплового баланса и расчёт температуры воздуха в техподполье <span className="font-mono">tп</span>; <strong>5.5</strong> Подбор утеплителя и влажностный режим ПТП.
                    </p>
                    <p className="text-cyan-200/90 text-[11px] bg-cyan-950/30 border border-cyan-700/40 rounded-lg px-3 py-1.5">
                      <strong>Для бассейна:</strong> линолеум в составе ПТП автоматически заменяется на{' '}
                      <strong>керамическую плитку (δ = 12 мм, λ = 0,81 Вт/(м·°С), μ = 0,012 мг/(м·ч·Па))</strong>.
                      Вы можете включить/выключить замену и изменить все 3 параметра прямо на вкладке
                      «5. Подвал» — в том числе <strong>после нажатия кнопки «Рассчитать»</strong>.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* ================= 5. КАК ИЗМЕНИТЬ ВСЕ ПАРАМЕТРЫ ================= */}
            {activeSection === 'overrides' && (
              <div className="space-y-4" data-testid="instruction-content-overrides">
                <p>
                  Открыть единый редактор тонкой настройки можно из{' '}
                  <strong className="text-white">верхней панели (☰ → «Параметры»)</strong> или по
                  кнопке <strong className="text-cyan-300">«Настроить параметры»</strong> на любой
                  вкладке. Изменённые значения подсвечиваются значком; сбросить любое поле к норме
                  СП можно очистив его или нажав «Сбросить все переопределения».
                </p>

                <div className="overflow-x-auto rounded-xl border border-slate-800">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-950 text-slate-400 border-b border-slate-800">
                        <th className="py-2 px-3">Категория / параметр</th>
                        <th className="py-2 px-3">Как изменить</th>
                        <th className="py-2 px-3">Ед. изм.</th>
                        <th className="py-2 px-3">После расчёта?</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      <tr>
                        <td className="py-2 px-3 font-semibold text-white">Условия эксплуатации (Авто / А / Б)</td>
                        <td className="py-2 px-3">«1. Шифр» → переключатель «Режим: Авто / А / Б» или «Параметры»</td>
                        <td className="py-2 px-3 font-mono text-slate-400">А / Б</td>
                        <td className="py-2 px-3 text-emerald-400 font-semibold">Да</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 font-semibold text-white">Условия ПТП (прим. 5.2)</td>
                        <td className="py-2 px-3">«1. Шифр» → «Условия ПТП» или «5. Подвал»</td>
                        <td className="py-2 px-3 font-mono text-slate-400">А / Б</td>
                        <td className="py-2 px-3 text-emerald-400 font-semibold">Да</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 font-semibold text-white">ФИО и группа студента</td>
                        <td className="py-2 px-3">«1. Шифр» → поля «ФИО студента», «Группа»</td>
                        <td className="py-2 px-3 font-mono text-slate-400">текст</td>
                        <td className="py-2 px-3 text-emerald-400 font-semibold">Да</td>
                      </tr>
                      <tr className="bg-rose-950/15">
                        <td className="py-2 px-3 font-semibold text-rose-200">Послойный состав стены / покрытия / ПТП</td>
                        <td className="py-2 px-3 text-slate-300">Нельзя изменять (задан шифром и закрыт от редактирования). Если требуется правка — отправьте «Запрос на изменение» администратору (☰)</td>
                        <td className="py-2 px-3 font-mono text-slate-400">мм, Вт/(м·°С), мг/(м·ч·Па)</td>
                        <td className="py-2 px-3 text-rose-400 font-semibold">Нет (закрыто)</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 font-semibold text-white">Толщина утеплителя δут</td>
                        <td className="py-2 px-3">Ползунок или поле ввода на вкладках «2. Стена», «3. Покрытие», «5. Подвал»</td>
                        <td className="py-2 px-3 font-mono text-slate-400">мм</td>
                        <td className="py-2 px-3 text-emerald-400 font-semibold">Да</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 font-semibold text-white">Пароизоляция (ПИ)</td>
                        <td className="py-2 px-3">На вкладках 2, 3, 5: кнопка «Добавить / Убрать ПИ», выбор материала, позиция слоя, ручной ввод Rп или μ</td>
                        <td className="py-2 px-3 font-mono text-slate-400">мм, м²·ч·Па/мг</td>
                        <td className="py-2 px-3 text-emerald-400 font-semibold">Да</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 font-semibold text-white">Плитка в бассейне (ПТП)</td>
                        <td className="py-2 px-3">«5. Подвал» → переключатель замены линолеума + поля δ (12), λ (0,81), μ (0,012)</td>
                        <td className="py-2 px-3 font-mono text-slate-400">мм, Вт/(м·°С), мг/(м·ч·Па)</td>
                        <td className="py-2 px-3 text-emerald-400 font-semibold">Да</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 font-semibold text-white">Коэффициенты αв, αн, αп, αв.цок, αн.цок</td>
                        <td className="py-2 px-3">«Параметры» → «Нормативы» (для ПТП — также прямо на вкладке «5. Подвал»)</td>
                        <td className="py-2 px-3 font-mono text-slate-400">Вт/(м²·°С)</td>
                        <td className="py-2 px-3 text-emerald-400 font-semibold">Да</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 font-semibold text-white">Rнорм (стена, покрытие, ПТП, окна), n, Δtн</td>
                        <td className="py-2 px-3">«Параметры» → «Нормативы и коэффициенты»</td>
                        <td className="py-2 px-3 font-mono text-slate-400">м²·°С/Вт, °C</td>
                        <td className="py-2 px-3 text-emerald-400 font-semibold">Да</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 font-semibold text-white">Многопустотная плита (h, d, шаг b)</td>
                        <td className="py-2 px-3">«3. Покрытие» → карточка геометрии плиты</td>
                        <td className="py-2 px-3 font-mono text-slate-400">мм</td>
                        <td className="py-2 px-3 text-emerald-400 font-semibold">Да</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 font-semibold text-white">Округление t до 0,1 °C и μвозд</td>
                        <td className="py-2 px-3">«Параметры» → «Влажностный режим»</td>
                        <td className="py-2 px-3 font-mono text-slate-400">флаг / мг/(м·ч·Па)</td>
                        <td className="py-2 px-3 text-emerald-400 font-semibold">Да</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 font-semibold text-white">Окна: Hэт, hцок, чердак, местность, cн, cп, d</td>
                        <td className="py-2 px-3">«4. Окна» → блок «Параметры здания для воздухопроницаемости»</td>
                        <td className="py-2 px-3 font-mono text-slate-400">м, б/р, A/B/C</td>
                        <td className="py-2 px-3 text-emerald-400 font-semibold">Да</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 font-semibold text-white">Подвал: Rцок, h₁.ст, tп.мин, φп, длины труб lобщ</td>
                        <td className="py-2 px-3">«5. Подвал» → блоки баланса и инженерных сетей</td>
                        <td className="py-2 px-3 font-mono text-slate-400">м²·°С/Вт, м, °C, %</td>
                        <td className="py-2 px-3 text-emerald-400 font-semibold">Да</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 font-semibold text-white">Масштаб чертежа AutoCAD (H, t min/max, E min/max, шаг)</td>
                        <td className="py-2 px-3">Вкладка «AutoCAD (графики)» → пресеты и 7 полей шкал</td>
                        <td className="py-2 px-3 font-mono text-slate-400">мм, °C, Па</td>
                        <td className="py-2 px-3 text-emerald-400 font-semibold">Да</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 font-semibold text-slate-300">Шифр, город, тип здания, N, климат tх.5/tн.от, tв/φв</td>
                        <td className="py-2 px-3">«1. Шифр» → до нажатия «Рассчитать»</td>
                        <td className="py-2 px-3 font-mono text-slate-400">код, °C, %</td>
                        <td className="py-2 px-3 text-amber-300">Только Мастер</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 font-semibold text-slate-300">План подвала L×B, Fпол, Hпод, h₁…h₄, стены, Ø труб</td>
                        <td className="py-2 px-3">«5. Подвал» → до нажатия «Рассчитать подвал»</td>
                        <td className="py-2 px-3 font-mono text-slate-400">м, м², мм</td>
                        <td className="py-2 px-3 text-amber-300">Только Мастер</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="p-3.5 rounded-xl bg-blue-950/30 border border-blue-800/50 text-xs text-blue-200">
                  <strong>Справочник материалов:</strong> в меню <strong>☰ → «Справочник материалов»</strong>{' '}
                  можно просматривать и искать материалы по Приложению Д СП 2.04.01-2020 с их{' '}
                  <span className="font-mono">ρ, λА, λБ, sА, sБ, μ</span>.
                </div>
              </div>
            )}

            {/* ================= 6. AUTOCAD 2024 (.DWG) И ГРАФИКИ ================= */}
            {activeSection === 'autocad' && (
              <div className="space-y-5" data-testid="instruction-content-autocad">
                {/* Важное пояснение про высоту рамки H */}
                <div className="p-4 rounded-xl bg-amber-950/40 border border-amber-500/50 flex items-start gap-3">
                  <Ruler className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs">
                    <div className="font-bold text-amber-300 text-sm">
                      Запомните: высота рамки H — это высота чертежа!
                    </div>
                    <p className="text-amber-100/90">
                      Все графики строятся в масштабе <strong className="text-white">1:1 в миллиметрах</strong>.
                      Ширина рамки <span className="font-mono text-white font-bold">W = Σδ</span> (равна суммарной толщине слоёв конструкции в мм),
                      а <strong className="text-amber-200">высота рамки H — это полная высота чертежа графика по вертикали в мм</strong>{' '}
                      (например, эталон <span className="font-mono text-white">H = 500 мм</span> или компактный{' '}
                      <span className="font-mono text-white">H = 210 мм</span>). Внутри экспортируемого{' '}
                      <span className="font-mono text-cyan-300">.dwg</span> вертикальный размер{' '}
                      <span className="font-mono">H = ... мм (высота рамки = высота чертежа)</span> вынесен справа от оси давлений.
                    </p>
                  </div>
                </div>

                {/* Прямой экспорт в AutoCAD 2024 (.dwg) */}
                <div className="p-4 rounded-xl bg-cyan-950/30 border border-cyan-600/40 space-y-2.5 text-xs">
                  <div className="font-bold text-cyan-200 text-sm flex items-center gap-2">
                    <Download className="w-4 h-4 text-cyan-400" />
                    <span>Прямой экспорт .DWG для AutoCAD 2024 (формат AC1032)</span>
                  </div>
                  <p className="text-slate-300">
                    На вкладке <strong>«AutoCAD (графики)»</strong> доступны 3 кнопки выгрузки:
                  </p>
                  <ul className="space-y-1 text-slate-300 list-disc pl-5">
                    <li>
                      <strong className="text-white">«Скачать .DWG (AutoCAD 2024)»</strong> — реальный бинарный файл <span className="font-mono text-cyan-300">.dwg (AC1032, AutoCAD 2018–2026)</span> для выбранного графика (Стена / Покрытие / ПТП). Левый нижний угол рамки привязан точно к <span className="font-mono text-cyan-300">#0,0</span>.
                    </li>
                    <li>
                      <strong className="text-white">«Все 3 графика в одном .DWG»</strong> — Стена (в <span className="font-mono">#0,0</span>), Покрытие и ПТП аккуратно разложены рядом в одном файле модели.
                    </li>
                    <li>
                      <strong className="text-white">«Скачать .DXF»</strong> — резервный текстовый ASCII DXF (<span className="font-mono">AC1032</span>) для старых версий, NanoCAD или КОМПАС-3D.
                    </li>
                  </ul>
                  <p className="text-[11px] text-slate-300">
                    В каждый <span className="font-mono text-cyan-300">.dwg</span> автоматически
                    добавляются: стрелки и полные подписи всех трёх осей (
                    <span className="font-mono">Температура t, °C</span>,{' '}
                    <span className="font-mono">Упругость / парц. давление пара E, e, Па</span>,{' '}
                    <span className="font-mono">Координата x, мм</span>), значения всех делений,
                    номера всех расчётных точек (<span className="font-mono">т.1…т.N</span>),
                    подписи значений <span className="font-mono">t, E, e</span> в каждой точке с
                    выносками без наложений, а также векторная таблица всех точек под легендой.
                  </p>
                  <p className="text-[11px] text-slate-400">
                    После открытия .dwg в AutoCAD 2024 выполните двойной клик колёсиком мыши (команда <span className="font-mono text-white">ПОКАЗАТЬ → Границы / ZOOM Extents</span>), чтобы весь чертёж встал по центру экрана.
                  </p>
                </div>

                {/* Таблица слоёв DWG */}
                <div className="space-y-2">
                  <div className="font-bold text-white text-sm">
                    Слои и порядок прорисовки в файле .DWG (строго по инструкции)
                  </div>
                  <div className="overflow-x-auto rounded-xl border border-slate-800">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-950 text-slate-400 border-b border-slate-800">
                          <th className="py-2 px-3">Имя слоя</th>
                          <th className="py-2 px-3">Цвет (ACI)</th>
                          <th className="py-2 px-3">Толщина / тип</th>
                          <th className="py-2 px-3">Назначение</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 font-mono text-[11px]">
                        <tr><td className="py-1.5 px-3 text-slate-300">Штриховка</td><td className="py-1.5 px-3">Серый (9)</td><td className="py-1.5 px-3">0.13 мм</td><td className="py-1.5 px-3 font-sans text-slate-400">Задний план — векторная штриховка слоёв</td></tr>
                        <tr><td className="py-1.5 px-3 text-rose-300">Зона_конденсации</td><td className="py-1.5 px-3">Красный (1)</td><td className="py-1.5 px-3">0.15 мм</td><td className="py-1.5 px-3 font-sans text-slate-400">Штриховка области e ≥ E (если есть)</td></tr>
                        <tr><td className="py-1.5 px-3 text-white">Разрез_Слои</td><td className="py-1.5 px-3">Белый/Чёрн. (7)</td><td className="py-1.5 px-3">0.25 мм</td><td className="py-1.5 px-3 font-sans text-slate-400">Вертикальные границы слоёв конструкции</td></tr>
                        <tr><td className="py-1.5 px-3 text-slate-300">Сетка_Оси</td><td className="py-1.5 px-3">Серый (8)</td><td className="py-1.5 px-3">0.15 мм</td><td className="py-1.5 px-3 font-sans text-slate-400">Сетка и засечки (как МАССИВПРЯМОУГ)</td></tr>
                        <tr><td className="py-1.5 px-3 text-white font-bold">Рамка</td><td className="py-1.5 px-3">Белый/Чёрн. (7)</td><td className="py-1.5 px-3">0.50 мм</td><td className="py-1.5 px-3 font-sans text-slate-400">Основная рамка W × H с углом в #0,0</td></tr>
                        <tr><td className="py-1.5 px-3 text-rose-400 font-bold">График_t</td><td className="py-1.5 px-3">Красный (1)</td><td className="py-1.5 px-3">0.35 мм</td><td className="py-1.5 px-3 font-sans text-slate-400">Полилиния температуры t(x)</td></tr>
                        <tr><td className="py-1.5 px-3 text-sky-400 font-bold">График_E_нас</td><td className="py-1.5 px-3">Синий (5)</td><td className="py-1.5 px-3">0.35 мм</td><td className="py-1.5 px-3 font-sans text-slate-400">Полилиния насыщенного пара E(x) (регистронезависимо)</td></tr>
                        <tr><td className="py-1.5 px-3 text-amber-400 font-bold">График_e_парц</td><td className="py-1.5 px-3">Оранж. (30)</td><td className="py-1.5 px-3">0.35 мм DASHED</td><td className="py-1.5 px-3 font-sans text-slate-400">Пунктирная полилиния парц. давления e(x)</td></tr>
                        <tr><td className="py-1.5 px-3 text-slate-200">Размеры</td><td className="py-1.5 px-3">Белый/Чёрн. (7)</td><td className="py-1.5 px-3">0.18 мм</td><td className="py-1.5 px-3 font-sans text-slate-400">Толщины δᵢ, Σδ и высота H чертежа</td></tr>
                        <tr><td className="py-1.5 px-3 text-slate-200">Подписи</td><td className="py-1.5 px-3">Белый/Чёрн. (7)</td><td className="py-1.5 px-3">0.18 мм</td><td className="py-1.5 px-3 font-sans text-slate-400">MText с маскировкой фона (UseDrawingWindowColor)</td></tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Ручное построение PLINE */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                    <div className="font-bold text-white">Если строите вручную через ПОЛИЛИНИЯ</div>
                    <p className="text-slate-400">
                      1) Перенесите левый нижний угол рамки <span className="font-mono">W × H</span> в <span className="font-mono text-cyan-300">#0,0</span>.<br />
                      2) <strong className="text-amber-300">Отключите F3 (ОСНАП) и F12 (ДИН)!</strong><br />
                      3) Введите <span className="font-mono text-white">ПОЛИЛИНИЯ</span> (<span className="font-mono">PLINE</span>) → нажмите «Копировать» для <span className="font-mono">t / E / e</span> → кликните в командную строку → <span className="font-mono text-white">Ctrl+V</span> → Enter.
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                    <div className="font-bold text-white flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-indigo-400" />
                      <span>Галерея чертежей (вкладка «Графики»)</span>
                    </div>
                    <p className="text-slate-400">
                      Все чертежи конструкций и графики <span className="font-mono">t, E, e</span> собраны на вкладке <strong>«Графики и чертежи»</strong>. Каждый рисунок (с контрастными подписями и белой обводкой поверх штриховки) можно скачать по отдельности или пакетом в <strong>PDF, JPEG, PNG, SVG или ZIP</strong>.
                    </p>
                  </div>
                </div>

                <p className="text-[11px] text-slate-400">
                  Подсказка по AutoCAD: для символа градуса «°» набирайте <span className="font-mono text-cyan-300">%%d</span> (например, <span className="font-mono">18%%dC</span> → 18°C); для засечек шкал используйте <span className="font-mono text-white">МАССИВПРЯМОУГ</span> (<span className="font-mono">ARRAYRECT</span>) с готовым шагом из карточек на вкладке AutoCAD.
                </p>
              </div>
            )}

            {/* ================= 7. СОХРАНЕНИЕ ПРОЕКТОВ ================= */}
            {activeSection === 'projects' && (
              <div className="space-y-4" data-testid="instruction-content-projects">
                <p>
                  Приложение хранит все ваши проекты локально в браузере в надёжной базе{' '}
                  <strong className="text-white">IndexedDB</strong>. В проект сохраняются{' '}
                  <strong>и шифр, и все настройки подвала (включая геометрию, зоны и трубы)</strong>,
                  а также все ручные переопределения из редактора «Параметры».
                </p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                    <div className="font-bold text-white flex items-center gap-1.5">
                      <Save className="w-4 h-4 text-emerald-400" />
                      <span>Быстрое сохранение</span>
                    </div>
                    <p className="text-slate-400">
                      В меню <strong>☰ → «Сохранить проект»</strong> текущее состояние мгновенно записывается в базу с датой и временем.
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                    <div className="font-bold text-white flex items-center gap-1.5">
                      <FolderOpen className="w-4 h-4 text-blue-400" />
                      <span>Открытие и восстановление</span>
                    </div>
                    <p className="text-slate-400">
                      В <strong>☰ → «Мои проекты»</strong> можно открыть любой сохранённый вариант: подтянутся и шифр, и параметры подвала.
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                    <div className="font-bold text-white flex items-center gap-1.5">
                      <HardDrive className="w-4 h-4 text-cyan-400" />
                      <span>Резервная копия JSON</span>
                    </div>
                    <p className="text-slate-400">
                      Чтобы перенести проект на другой компьютер или браузер, экспортируйте его в файл <span className="font-mono">.json</span> и импортируйте обратно.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* ================= 8. ЭКСПОРТ И ОТЧЁТЫ ================= */}
            {activeSection === 'export' && (
              <div className="space-y-4" data-testid="instruction-content-export">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-4 rounded-xl bg-indigo-950/30 border border-indigo-600/40 space-y-1.5">
                    <div className="font-bold text-indigo-200 flex items-center gap-2 text-sm">
                      <FileText className="w-4 h-4 text-indigo-400" />
                      <span>Microsoft Word (.docx, ГОСТ 2.105)</span>
                    </div>
                    <p className="text-slate-300">
                      Полноценная пояснительная записка с редактируемыми математическими формулами{' '}
                      <strong className="text-white">OMML</strong>, таблицами, чертежами конструкций,
                      графиками <span className="font-mono">t, E, e</span> и штампами ЕСКД.
                    </p>
                    <p className="text-[11px] text-indigo-300">
                      Доступно без пароля при активации обоих ключей («Шифр» + «Подвал») или мастер-лицензии (иначе по паролю).
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-cyan-950/30 border border-cyan-600/40 space-y-1.5">
                    <div className="font-bold text-cyan-200 flex items-center gap-2 text-sm">
                      <Compass className="w-4 h-4 text-cyan-400" />
                      <span>AutoCAD 2024 (.dwg / .dxf)</span>
                    </div>
                    <p className="text-slate-300">
                      Нативные бинарные чертежи <span className="font-mono text-white">.dwg (AC1032)</span> для
                      стены, покрытия и ПТП (по отдельности в <span className="font-mono">#0,0</span> и
                      все 3 графика в одном файле) + резервный <span className="font-mono">.dxf</span>.
                    </p>
                    <p className="text-[11px] text-cyan-300">
                      Доступно на вкладке «AutoCAD (графики)». Высота рамки H = высота чертежа.
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                    <div className="font-bold text-white flex items-center gap-2 text-sm">
                      <ImageIcon className="w-4 h-4 text-blue-400" />
                      <span>PDF и галерея рисунков</span>
                    </div>
                    <p className="text-slate-300">
                      Во вкладке <strong>«6. Отчёт (ГОСТ)»</strong> доступна печать и сохранение в{' '}
                      <strong>PDF</strong>. Во вкладке <strong>«Графики и чертежи»</strong> все
                      рисунки можно скачать по отдельности или архивом (<strong>PDF, JPEG, PNG, SVG, ZIP</strong>).
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-emerald-950/25 border border-emerald-700/40 space-y-1.5">
                    <div className="font-bold text-emerald-300 flex items-center gap-2 text-sm">
                      <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                      <span>Microsoft Excel (.xlsx, 16 листов)</span>
                    </div>
                    <p className="text-slate-300">
                      Автономная расчётная книга с живыми формулами, листами «В_отчет»,
                      «Формулы_расчета», 6 графиками Шибеко и листом «AutoCAD_Графики».
                    </p>
                    <p className="text-[11px] text-amber-300 font-semibold flex items-center gap-1">
                      <Crown className="w-3.5 h-3.5 shrink-0" />
                      <span>Кнопка экспорта в Excel отображается только при активации мастер-лицензии.</span>
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* ================= 9. FAQ И АВТОР ================= */}
            {activeSection === 'faq' && (
              <div className="space-y-5" data-testid="instruction-content-faq">
                {/* Карточка разработчика — НА ПЕРВОМ МЕСТЕ */}
                <div
                  data-testid="faq-author-card"
                  className="p-4 rounded-xl bg-gradient-to-r from-blue-950/70 via-slate-950 to-indigo-950/60 border border-blue-500/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg"
                >
                  <div className="space-y-0.5 text-xs">
                    <div className="text-[10px] uppercase tracking-wider text-blue-300 font-semibold">
                      Разработчик приложения и поддержка
                    </div>
                    <div className="text-sm sm:text-base font-bold text-white">{contact.fullName}</div>
                    <div className="text-slate-300">
                      {contact.university}
                      {contact.groupName ? (
                        <>
                          {' '}· группа <span className="font-mono text-white">{contact.groupName}</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                  <a
                    href={telegramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="faq-author-telegram-link"
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold shadow transition shrink-0"
                  >
                    <span>Telegram: {contact.telegram}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </a>
                </div>

                <div className="space-y-2.5 text-xs">
                  {[
                    [
                      'Где снова открыть эту инструкцию, если я её закрыл?',
                      'Инструкция всегда доступна в боковом меню: нажмите кнопку «Меню» ☰ в правом верхнем углу экрана и выберите «Инструкция пользователя».',
                    ],
                    [
                      'Можно ли изменить послойный состав стены, покрытия или ПТП?',
                      'Нет, послойный состав конструкций нельзя изменять — он жёстко задан вашим шифром задания и закрыт от редактирования. Вы можете менять толщину основного утеплителя δут, добавлять/настраивать пароизоляцию и (для бассейна) менять параметры керамической плитки. Если нужна правка слоёв — отправьте «Запрос на изменение» администратору через меню ☰.',
                    ],
                    [
                      'Как попросить администратора изменить зафиксированный шифр или параметры подвала?',
                      'Откройте боковое меню «Меню» ☰ → «Запрос на изменение» (или нажмите соответствующую кнопку в окне ключей). Выберите нужные параметры, укажите желаемые значения и отправьте заявку: она сохранится в списке изменений, подсветит вашу лицензию у администратора, а после отправки вы сможете в 1 клик продублировать уведомление в Telegram или на почту.',
                    ],
                    [
                      'Почему я нажал «Рассчитать», а преподаватель сказал сменить условия А на Б?',
                      'Переключите режим прямо на вкладке «1. Шифр» (кнопки «Авто / А / Б» и «Условия ПТП: Авто / А / Б») или в редакторе «Параметры». Условия эксплуатации НЕ блокируются после расчёта и сразу пересчитывают всю работу.',
                    ],
                    [
                      'Куда пропала кнопка «Скачать Excel (.xlsx)» с первой страницы?',
                      'Экспорт в Excel (.xlsx) доступен только при активации мастер-лицензии. Для сдачи курсовой используйте экспорт пояснительной записки Word (.docx), PDF, галерею рисунков и экспорт .dwg для AutoCAD 2024.',
                    ],
                    [
                      'Как открыть скачанный .dwg в AutoCAD 2024, если лист кажется пустым?',
                      'Дважды кликните колёсиком мыши (или введите команду ПОКАЗАТЬ → Границы / Z → E). Левый нижний угол рамки находится точно в координатах #0,0, ширина W = Σδ мм, высота рамки H = высота чертежа в мм.',
                    ],
                    [
                      'Почему для ПТП коэффициент αп = 11 или 17, а не 23 Вт/(м²·°С)?',
                      'Техподполье — замкнутое пространство без ветра. По СП 2.04.01-2020 для гладкого потолка подполья принимается αп = 11, для ребристого — αп = 17 Вт/(м²·°С) (23 относится только к наружному воздуху).',
                    ],
                    [
                      'Как в бассейне изменить керамическую плитку в ПТП?',
                      'Откройте вкладку «5. Подвал» — там автоматически подставлена керамическая плитка (δ = 12 мм, λ = 0,81, μ = 0,012) вместо линолеума. Переключатель и все 3 значения можно менять даже после нажатия кнопки «Рассчитать».',
                    ],
                    [
                      'Как получить ключ доступа или связаться с автором?',
                      'Напишите разработчику в Telegram (контакт в самом верху этого раздела) и укажите ваш ключ или ФИО.',
                    ],
                  ].map(([q, a], idx) => (
                    <div key={idx} className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                      <div className="font-bold text-white">{q}</div>
                      <p className="text-slate-400">{a}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </main>
        </div>

        {/* Подвал модалки */}
        <footer className="px-4 sm:px-6 py-3 bg-slate-950/90 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="space-y-0.5">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={dontShowAgain}
                onChange={(e) => handleToggleDontShow(e.target.checked)}
                className="w-4 h-4 rounded accent-blue-600 cursor-pointer"
              />
              <span>Больше не показывать автоматически при запуске</span>
            </label>
            <div
              data-testid="instruction-footer-sidemenu-hint"
              className="text-[11px] text-slate-400 pl-6"
            >
              Инструкция всегда доступна в боковом меню: <strong className="text-cyan-300">«Меню» ☰ → «Инструкция пользователя»</strong>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2">
            {prevSection && (
              <button
                type="button"
                onClick={() => setActiveSection(prevSection.id)}
                className="px-3 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer"
              >
                ← {prevSection.shortTitle}
              </button>
            )}
            {nextSection && (
              <button
                type="button"
                onClick={() => setActiveSection(nextSection.id)}
                className="px-3 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 transition cursor-pointer"
              >
                {nextSection.shortTitle} →
              </button>
            )}
            <button
              type="button"
              data-testid="instruction-modal-understood-btn"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white shadow transition flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Понятно, перейти к расчёту</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
