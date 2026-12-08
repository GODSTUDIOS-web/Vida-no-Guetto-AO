import { useState } from 'react';
import { X } from 'lucide-react';
import type {
  ActiveJobMission,
  AnimationState,
  BankTransaction,
  CharacterAppearance,
  CharacterProfile,
  GraphicsPreset,
  GraphicsSettings,
  InventoryItem,
  JobDefinition,
  OwnedVehicle,
  PropertyItem,
  VehicleDefinition,
  WeatherType,
} from '../shared/types';
import { getCharacterModel, listCharacterModels } from '../game/player/characterRegistry';
import type { ActivePanelId } from './GameHud';
import type { MobileControlSettings, MobileControlEnableMode, MobileControlsLayout } from '../game/mobile/mobileConfig';

interface RoleplayDrawerProps {
  panel: Exclude<ActivePanelId, null | 'admin'>;
  character: CharacterProfile;
  transactions: BankTransaction[];
  jobs: JobDefinition[];
  properties: PropertyItem[];
  vehicles: OwnedVehicle[];
  catalog: VehicleDefinition[];
  inventory: InventoryItem[];
  graphics: GraphicsSettings;
  mobileSettings: MobileControlSettings;
  activeMission: ActiveJobMission | null;
  onClose: () => void;
  onUpdateCharacter: (name: string, appearance: CharacterAppearance) => Promise<void>;
  onTriggerEmote: (anim: AnimationState) => void;
  onOpenAnimTester: () => void;
  onAddFriend: (targetName: string) => Promise<void>;
  onMarry: (partnerName: string) => Promise<void>;
  onBankAction: (kind: 'deposit' | 'withdraw' | 'transfer', amount: number, recipient?: string) => Promise<void>;
  onStartJob: (job: JobDefinition) => Promise<void>;
  onBuyProperty: (id: string) => Promise<void>;
  onRentProperty: (id: string) => Promise<void>;
  onDecorateProperty: (id: string, theme: 'classic' | 'modern' | 'street') => Promise<void>;
  onBuyVehicle: (modelKey: VehicleDefinition['modelKey'], color: string) => Promise<void>;
  onSpawnVehicle: (id: string) => Promise<void>;
  onRefuelVehicle: (id: string) => Promise<void>;
  onInventoryAction: (itemId: string, action: 'equip' | 'use' | 'store') => Promise<void>;
  onUpdateGraphics: (next: GraphicsSettings) => void;
  onUpdateMobileSettings: (next: MobileControlSettings) => void;
  onResetMobileSettings: () => void;
  onTeleport: (x: number, z: number) => void;
}

export function RoleplayDrawer({
  panel,
  character,
  transactions,
  jobs,
  properties,
  vehicles,
  catalog,
  inventory,
  graphics,
  mobileSettings,
  activeMission,
  onClose,
  onUpdateCharacter,
  onTriggerEmote,
  onOpenAnimTester,
  onAddFriend,
  onMarry,
  onBankAction,
  onStartJob,
  onBuyProperty,
  onRentProperty,
  onDecorateProperty,
  onBuyVehicle,
  onSpawnVehicle,
  onRefuelVehicle,
  onInventoryAction,
  onUpdateGraphics,
  onUpdateMobileSettings,
  onResetMobileSettings,
  onTeleport,
}: RoleplayDrawerProps) {
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [settingsTab, setSettingsTab] = useState<'enb' | 'mobile'>('enb');

  // Character state
  const [editName, setEditName] = useState(character.name);
  const [app, setApp] = useState<CharacterAppearance>(character.appearance);
  const [friendInput, setFriendInput] = useState('');
  const [spouseInput, setSpouseInput] = useState(character.spouseName ?? '');

  // Bank state
  const [bankAmount, setBankAmount] = useState('500');
  const [transferTo, setTransferTo] = useState('');

  // Vehicle color picker
  const [vehColor, setVehColor] = useState('#16a34a');

  const wrap = async (fn: () => Promise<void>, successText?: string) => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await fn();
      if (successText) setStatusMsg(successText);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro na operação.');
    }
  };

  const titles: Record<Exclude<ActivePanelId, null | 'admin'>, string> = {
    character: 'Personagem & Social',
    inventory: 'Inventário & Equipamentos',
    jobs: 'Central de Empregos',
    bank: 'Banco Central de Los Santos',
    properties: 'Imobiliária & Moradias',
    vehicles: 'Concessionária & Garagem',
    graphics: 'Configurações (ENB & MOBILE)',
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/65 p-4 pointer-events-auto">
      <div className="w-full max-w-2xl max-h-[84vh] flex flex-col rounded border border-[#2c3b30] bg-[#0f1511] text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#243228] px-5 py-3.5">
          <div>
            <h2 className="text-base font-extrabold uppercase tracking-wide text-emerald-400">{titles[panel]}</h2>
            <p className="text-xs text-slate-400">
              {character.name} · Nível {character.level} ({character.xp} XP) · Carteira ${character.cash} · Banco ${character.bankBalance}
            </p>
          </div>
          <button type="button" aria-label="Fechar painel" onClick={onClose} className="cursor-pointer text-slate-400 hover:text-white p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        {(errorMsg || statusMsg) && (
          <div className="px-5 pt-3">
            {errorMsg && <div className="rounded bg-rose-950/80 border border-rose-700 px-3 py-2 text-xs text-rose-200">{errorMsg}</div>}
            {statusMsg && <div className="rounded bg-emerald-950/80 border border-emerald-700 px-3 py-2 text-xs text-emerald-200">{statusMsg}</div>}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-sm">
          {panel === 'character' && (
            <>
              <div>
                <div className="text-xs font-bold uppercase text-amber-300 mb-2">
                  Seleção de Modelo (Pipeline GLB / DFF)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {listCharacterModels().map((model) => {
                    const selected = (app.modelId || 'man_casual_02') === model.id;
                    return (
                      <button
                        key={model.id}
                        type="button"
                        onClick={() => {
                          const nextApp: CharacterAppearance = {
                            ...model.defaultAppearance,
                            modelId: model.id,
                          };
                          setApp(nextApp);
                          wrap(() => onUpdateCharacter(editName, nextApp), `Modelo alterado para ${model.label}!`);
                        }}
                        className={`cursor-pointer rounded border p-3 text-left transition-colors ${
                          selected
                            ? 'bg-emerald-900/60 border-emerald-400 text-white'
                            : 'bg-[#141c16] border-slate-700 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <div className="font-extrabold text-xs uppercase">{model.label}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{model.roleLabel}</div>
                        <div className="text-[10px] text-emerald-400 mt-1">{model.dffName} / {model.txdName}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="char-name" className="block text-xs font-bold text-slate-300 mb-1">Nome RP</label>
                  <input
                    id="char-name"
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full rounded border border-slate-700 bg-[#17211a] px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label htmlFor="char-hat" className="block text-xs font-bold text-slate-300 mb-1">Chapéu / Bandana</label>
                  <select
                    id="char-hat"
                    value={app.hatStyle}
                    onChange={(e) => setApp({ ...app, hatStyle: e.target.value as CharacterAppearance['hatStyle'] })}
                    className="w-full rounded border border-slate-700 bg-[#17211a] px-3 py-2 text-sm text-white"
                  >
                    <option value="cap">Boné Guetto</option>
                    <option value="bandana">Bandana</option>
                    <option value="beanie">Gorro</option>
                    <option value="none">Sem chapéu</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="char-shirt" className="block text-xs font-bold text-slate-300 mb-1">Cor da Camisa</label>
                  <input id="char-shirt" type="color" value={app.shirtColor} onChange={(e) => setApp({ ...app, shirtColor: e.target.value })} className="h-9 w-full rounded bg-[#17211a]" />
                </div>
                <div>
                  <label htmlFor="char-pants" className="block text-xs font-bold text-slate-300 mb-1">Cor da Calça</label>
                  <input id="char-pants" type="color" value={app.pantsColor} onChange={(e) => setApp({ ...app, pantsColor: e.target.value })} className="h-9 w-full rounded bg-[#17211a]" />
                </div>
              </div>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <input type="checkbox" checked={app.glasses} onChange={(e) => setApp({ ...app, glasses: e.target.checked })} />
                  Óculos escuros
                </label>
                <button
                  type="button"
                  onClick={() => wrap(() => onUpdateCharacter(editName, app), 'Aparência salva no servidor!')}
                  className="cursor-pointer rounded bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-bold uppercase text-white"
                >
                  Salvar Personagem
                </button>
              </div>

              <div className="border-t border-slate-800 pt-3">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-xs font-bold uppercase text-amber-300">Animações IFP & Expressões</div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAnimTester();
                    }}
                    className="cursor-pointer rounded bg-red-600/80 hover:bg-red-500 px-2.5 py-1 text-[10px] font-bold uppercase text-white"
                  >
                    Abrir Testador IFP
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {([
                    ['wave', 'Acenar'],
                    ['point', 'Apontar'],
                    ['talk', 'Conversar'],
                    ['sit', 'Sentar'],
                    ['crouch', 'Agachar'],
                    ['stand_up', 'Levantar'],
                    ['block', 'Defender'],
                    ['punch', 'Soco'],
                    ['kick', 'Chute'],
                  ] as Array<[AnimationState, string]>).map(([anim, label]) => (
                    <button
                      key={anim}
                      type="button"
                      onClick={() => {
                        onTriggerEmote(anim);
                        onClose();
                      }}
                      className="cursor-pointer rounded border border-slate-700 bg-[#17211a] hover:bg-emerald-800 px-3 py-1.5 text-xs font-semibold"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-slate-800 pt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="text-xs font-bold text-slate-300 mb-1">Amigos ({character.friends.length})</div>
                  <div className="flex gap-1.5 mb-2">
                    <input
                      type="text"
                      value={friendInput}
                      onChange={(e) => setFriendInput(e.target.value)}
                      placeholder="Nome do amigo"
                      className="flex-1 rounded border border-slate-700 bg-[#17211a] px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => wrap(() => onAddFriend(friendInput), 'Amigo adicionado!')}
                      className="cursor-pointer rounded bg-sky-600 hover:bg-sky-500 px-3 py-1.5 text-xs font-bold"
                    >
                      Adicionar
                    </button>
                  </div>
                  <div className="text-xs text-slate-400">{character.friends.join(', ') || 'Sem amigos ainda.'}</div>
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-300 mb-1">Relacionamento / Casamento</div>
                  <div className="flex gap-1.5 mb-2">
                    <input
                      type="text"
                      value={spouseInput}
                      onChange={(e) => setSpouseInput(e.target.value)}
                      placeholder="Nome do cônjuge"
                      className="flex-1 rounded border border-slate-700 bg-[#17211a] px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => wrap(() => onMarry(spouseInput), 'Estado civil atualizado!')}
                      className="cursor-pointer rounded bg-amber-600 hover:bg-amber-500 px-3 py-1.5 text-xs font-bold"
                    >
                      Atualizar
                    </button>
                  </div>
                  <div className="text-xs text-slate-400">
                    {character.spouseName ? `Casado(a) com ${character.spouseName}` : 'Solteiro(a)'}
                  </div>
                </div>
              </div>
            </>
          )}

          {panel === 'bank' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded border border-slate-800 bg-[#141d17] p-3">
                  <div className="text-[11px] uppercase text-slate-400 font-bold">Dinheiro em Carteira</div>
                  <div className="text-2xl font-black text-emerald-400 tabular-nums">${character.cash.toLocaleString('pt-BR')}</div>
                </div>
                <div className="rounded border border-slate-800 bg-[#141d17] p-3">
                  <div className="text-[11px] uppercase text-slate-400 font-bold">Saldo Bancário</div>
                  <div className="text-2xl font-black text-amber-300 tabular-nums">${character.bankBalance.toLocaleString('pt-BR')}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                <div>
                  <label htmlFor="bank-amt" className="block text-xs font-bold text-slate-300 mb-1">Valor ($)</label>
                  <input
                    id="bank-amt"
                    type="number"
                    min={1}
                    value={bankAmount}
                    onChange={(e) => setBankAmount(e.target.value)}
                    className="w-full rounded border border-slate-700 bg-[#17211a] px-3 py-2 text-sm text-white tabular-nums"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => wrap(() => onBankAction('deposit', Number(bankAmount)), 'Depósito concluído!')}
                  className="cursor-pointer rounded bg-emerald-600 hover:bg-emerald-500 py-2.5 text-xs font-bold uppercase text-white"
                >
                  Depositar
                </button>
                <button
                  type="button"
                  onClick={() => wrap(() => onBankAction('withdraw', Number(bankAmount)), 'Saque realizado!')}
                  className="cursor-pointer rounded bg-amber-600 hover:bg-amber-500 py-2.5 text-xs font-bold uppercase text-white"
                >
                  Sacar
                </button>
              </div>

              <div className="flex gap-2 items-end border-t border-slate-800 pt-3">
                <div className="flex-1">
                  <label htmlFor="bank-to" className="block text-xs font-bold text-slate-300 mb-1">Transferir para Jogador</label>
                  <input
                    id="bank-to"
                    type="text"
                    value={transferTo}
                    onChange={(e) => setTransferTo(e.target.value)}
                    placeholder="ex: Sweet_LS"
                    className="w-full rounded border border-slate-700 bg-[#17211a] px-3 py-2 text-sm text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => wrap(() => onBankAction('transfer', Number(bankAmount), transferTo), 'Transferência enviada!')}
                  className="cursor-pointer rounded bg-sky-600 hover:bg-sky-500 px-4 py-2.5 text-xs font-bold uppercase text-white"
                >
                  Transferir
                </button>
              </div>

              <div className="border-t border-slate-800 pt-3">
                <div className="text-xs font-bold uppercase text-slate-400 mb-2">Histórico de Transações</div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {transactions.map((tx) => (
                    <div key={tx.id} className="flex items-center justify-between rounded bg-[#141c16] px-3 py-1.5 text-xs">
                      <span className="text-slate-200">{tx.description}</span>
                      <span className="font-bold tabular-nums text-emerald-300">${tx.amount}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {panel === 'jobs' && (
            <div className="space-y-3">
              {activeMission && (
                <div className="rounded border border-emerald-600 bg-emerald-950/60 p-3 flex items-center justify-between">
                  <div className="text-xs text-emerald-200">
                    Missão ativa ({activeMission.stage === 'pickup' ? 'Ir ao ponto de coleta' : 'Entregar no destino'}) — Recompensa: ${activeMission.rewardCash}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onTeleport(activeMission.targetX, activeMission.targetZ);
                      onClose();
                    }}
                    className="cursor-pointer rounded bg-emerald-600 px-3 py-1 text-xs font-bold text-white"
                  >
                    Ir ao Local
                  </button>
                </div>
              )}
              {jobs.map((job) => (
                <div key={job.id} className="rounded border border-slate-800 bg-[#141c16] p-3.5 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-bold text-white">{job.title} <span className="text-xs text-amber-300">· {job.category}</span></div>
                    <div className="text-xs text-slate-400 mt-0.5">{job.description}</div>
                    <div className="text-xs text-emerald-400 font-semibold mt-1 tabular-nums">
                      Salário Base: ${job.baseSalary} · +{job.xpReward} XP · {job.district}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => wrap(async () => { await onStartJob(job); onClose(); })}
                    className="cursor-pointer shrink-0 rounded bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-bold uppercase text-white"
                  >
                    Iniciar Rota
                  </button>
                </div>
              ))}
            </div>
          )}

          {panel === 'properties' && (
            <div className="space-y-3">
              {properties.map((prop) => {
                const isMine = prop.ownerId === character.id;
                const isRented = prop.rentedById === character.id;
                return (
                  <div key={prop.id} className="rounded border border-slate-800 bg-[#141c16] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-white">{prop.name}</div>
                      <div className="text-xs text-slate-400">
                        {prop.district} · Compra: <span className="text-emerald-400 font-bold">${prop.price}</span> · Aluguel: ${prop.rentPerCycle} · Decoração: {prop.decorTheme}
                      </div>
                      <div className="text-xs text-amber-300 mt-0.5">
                        {prop.ownerName ? `Proprietário: ${prop.ownerName}` : isRented ? 'Alugada por você' : 'Disponível'}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {!prop.ownerId && (
                        <>
                          <button
                            type="button"
                            onClick={() => wrap(() => onBuyProperty(prop.id), 'Propriedade adquirida!')}
                            className="cursor-pointer rounded bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white"
                          >
                            Comprar
                          </button>
                          <button
                            type="button"
                            onClick={() => wrap(() => onRentProperty(prop.id), 'Aluguel ativado!')}
                            className="cursor-pointer rounded bg-sky-600 hover:bg-sky-500 px-3 py-1.5 text-xs font-bold text-white"
                          >
                            Alugar
                          </button>
                        </>
                      )}
                      {(isMine || isRented) && (
                        <select
                          aria-label={`Decorar ${prop.name}`}
                          value={prop.decorTheme}
                          onChange={(e) =>
                            wrap(() => onDecorateProperty(prop.id, e.target.value as 'classic' | 'modern' | 'street'), 'Decoração aplicada!')
                          }
                          className="rounded border border-slate-700 bg-[#1a241d] px-2 py-1 text-xs"
                        >
                          <option value="classic">Clássica</option>
                          <option value="modern">Moderna</option>
                          <option value="street">Guetto Street</option>
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onTeleport(prop.x, prop.z + 7);
                          onClose();
                        }}
                        className="cursor-pointer rounded border border-slate-700 px-3 py-1.5 text-xs font-semibold"
                      >
                        Visitar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {panel === 'vehicles' && (
            <div className="space-y-4">
              <div>
                <div className="text-xs font-bold uppercase text-amber-300 mb-2">Minha Garagem ({vehicles.filter((v) => v.ownerId === character.id).length})</div>
                <div className="space-y-2">
                  {vehicles
                    .filter((v) => v.ownerId === character.id)
                    .map((v) => (
                      <div key={v.id} className="rounded border border-slate-800 bg-[#141c16] p-3 flex items-center justify-between">
                        <div>
                          <div className="font-bold text-white">{v.name}</div>
                          <div className="text-xs text-slate-400 tabular-nums">Combustível: {Math.round(v.fuel)} / {v.maxFuel}L</div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => wrap(() => onRefuelVehicle(v.id), 'Tanque cheio!')}
                            className="cursor-pointer rounded bg-amber-600 hover:bg-amber-500 px-3 py-1.5 text-xs font-bold text-white"
                          >
                            Abastecer
                          </button>
                          <button
                            type="button"
                            onClick={() => wrap(async () => { await onSpawnVehicle(v.id); onClose(); })}
                            className="cursor-pointer rounded bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white"
                          >
                            Chamar aqui
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </div>

              <div className="border-t border-slate-800 pt-3">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-xs font-bold uppercase text-sky-300">Concessionária Los Santos</div>
                  <label className="flex items-center gap-2 text-xs">
                    Cor:
                    <input type="color" value={vehColor} onChange={(e) => setVehColor(e.target.value)} className="h-6 w-10 rounded bg-transparent" />
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {catalog.map((cat) => (
                    <div key={cat.id} className="rounded border border-slate-800 bg-[#141c16] p-3 flex items-center justify-between">
                      <div>
                        <div className="font-bold text-white text-xs">{cat.name}</div>
                        <div className="text-[11px] text-emerald-400 font-bold tabular-nums">${cat.price}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => wrap(() => onBuyVehicle(cat.modelKey, vehColor), `${cat.name} comprado!`)}
                        className="cursor-pointer rounded bg-sky-600 hover:bg-sky-500 px-3 py-1.5 text-xs font-bold text-white"
                      >
                        Comprar
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {panel === 'inventory' && (
            <div className="space-y-2.5">
              {inventory.map((item) => (
                <div key={item.id} className="rounded border border-slate-800 bg-[#141c16] p-3 flex items-center justify-between">
                  <div>
                    <div className="font-bold text-white">
                      {item.name} <span className="text-xs text-slate-400">x{item.quantity}</span>
                    </div>
                    <div className="text-xs text-slate-400">
                      {item.effectLabel} · {item.equipped ? 'Equipado' : item.stored ? 'No Armário' : 'Na Mochila'}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    {item.category === 'consumable' ? (
                      <button
                        type="button"
                        onClick={() => wrap(() => onInventoryAction(item.id, 'use'), 'Item utilizado!')}
                        className="cursor-pointer rounded bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white"
                      >
                        Usar
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => wrap(() => onInventoryAction(item.id, 'equip'), 'Equipamento atualizado!')}
                        className="cursor-pointer rounded bg-sky-600 hover:bg-sky-500 px-3 py-1.5 text-xs font-bold text-white"
                      >
                        {item.equipped ? 'Remover' : 'Equipar'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => wrap(() => onInventoryAction(item.id, 'store'), 'Armazenamento atualizado!')}
                      className="cursor-pointer rounded border border-slate-700 px-3 py-1.5 text-xs font-semibold"
                    >
                      {item.stored ? 'Retirar' : 'Guardar'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {panel === 'graphics' && (
            <div className="space-y-4">
              {/* Settings Category Tabs: ENB Graphics vs MOBILE Controls */}
              <div className="flex gap-2 border-b border-slate-800 pb-2.5">
                <button
                  type="button"
                  onClick={() => setSettingsTab('enb')}
                  className={`cursor-pointer rounded px-3 py-1.5 text-xs font-extrabold uppercase ${
                    settingsTab === 'enb'
                      ? 'bg-emerald-700 text-white'
                      : 'bg-[#141c16] text-slate-300 hover:text-white'
                  }`}
                >
                  Gráficos ENB & Clima
                </button>
                <button
                  type="button"
                  data-testid="settings-mobile-tab"
                  onClick={() => setSettingsTab('mobile')}
                  className={`cursor-pointer rounded px-3 py-1.5 text-xs font-extrabold uppercase ${
                    settingsTab === 'mobile'
                      ? 'bg-red-600 text-white'
                      : 'bg-[#141c16] text-slate-300 hover:text-white'
                  }`}
                >
                  MOBILE
                </button>
              </div>

              {settingsTab === 'enb' ? (
                <>
                  <div>
                    <div className="text-xs font-bold uppercase text-slate-300 mb-2">Preset Gráfico (Estilo ENB Series)</div>
                    <div className="grid grid-cols-3 gap-2">
                      {([
                        ['low', 'Baixo (Desempenho)'],
                        ['medium', 'Médio'],
                        ['enb_high', 'Alto (ENB Completo)'],
                      ] as Array<[GraphicsPreset, string]>).map(([preset, label]) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() =>
                            onUpdateGraphics({
                              ...graphics,
                              preset,
                              shadows: preset !== 'low',
                              bloom: preset === 'enb_high',
                              colorGrading: preset !== 'low',
                              ambientOcclusion: preset === 'enb_high',
                            })
                          }
                          className={`cursor-pointer rounded border py-2 text-xs font-bold ${
                            graphics.preset === preset
                              ? 'bg-emerald-700 border-emerald-400 text-white'
                              : 'bg-[#141c16] border-slate-700 text-slate-300'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <label className="flex items-center gap-2 rounded border border-slate-800 bg-[#141c16] p-2.5">
                      <input
                        type="checkbox"
                        checked={graphics.shadows}
                        onChange={(e) => onUpdateGraphics({ ...graphics, shadows: e.target.checked })}
                      />
                      Sombras Dinâmicas
                    </label>
                    <label className="flex items-center gap-2 rounded border border-slate-800 bg-[#141c16] p-2.5">
                      <input
                        type="checkbox"
                        checked={graphics.bloom}
                        onChange={(e) => onUpdateGraphics({ ...graphics, bloom: e.target.checked })}
                      />
                      Bloom ENB
                    </label>
                    <label className="flex items-center gap-2 rounded border border-slate-800 bg-[#141c16] p-2.5">
                      <input
                        type="checkbox"
                        checked={graphics.colorGrading}
                        onChange={(e) => onUpdateGraphics({ ...graphics, colorGrading: e.target.checked })}
                      />
                      Color Grading & Vinheta
                    </label>
                    <label className="flex items-center gap-2 rounded border border-slate-800 bg-[#141c16] p-2.5">
                      <input
                        type="checkbox"
                        checked={graphics.ambientOcclusion}
                        onChange={(e) => onUpdateGraphics({ ...graphics, ambientOcclusion: e.target.checked })}
                      />
                      Oclusão Ambiental
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="gfx-weather" className="block text-xs font-bold text-slate-300 mb-1">Clima de Los Santos</label>
                      <select
                        id="gfx-weather"
                        value={graphics.weather}
                        onChange={(e) => onUpdateGraphics({ ...graphics, weather: e.target.value as WeatherType })}
                        className="w-full rounded border border-slate-700 bg-[#17211a] px-3 py-2 text-sm text-white"
                      >
                        <option value="clear">Céu Limpo</option>
                        <option value="sunset_haze">Neblina Dourada (ENB)</option>
                        <option value="rain">Chuva & Reflexos</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="gfx-time" className="block text-xs font-bold text-slate-300 mb-1">
                        Hora do Dia ({graphics.timeOfDay < 0 ? 'Ciclo Automático' : `${Math.floor(graphics.timeOfDay)}h`})
                      </label>
                      <input
                        id="gfx-time"
                        type="range"
                        min={-1}
                        max={23}
                        step={1}
                        value={graphics.timeOfDay}
                        onChange={(e) => onUpdateGraphics({ ...graphics, timeOfDay: Number(e.target.value) })}
                        className="w-full"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div data-testid="mobile-settings-section" className="space-y-3.5 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="mob-enable" className="block font-bold text-slate-300 mb-1">
                        Modo Controles Touch
                      </label>
                      <select
                        id="mob-enable"
                        value={mobileSettings.enabledMode}
                        onChange={(e) =>
                          onUpdateMobileSettings({
                            ...mobileSettings,
                            enabledMode: e.target.value as MobileControlEnableMode,
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-[#17211a] px-3 py-2 text-white"
                      >
                        <option value="auto">Automático (Touch/Celular)</option>
                        <option value="always">Sempre Ativo</option>
                        <option value="off">Desativado</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="mob-layout" className="block font-bold text-slate-300 mb-1">
                        Posição / Layout dos Controles
                      </label>
                      <select
                        id="mob-layout"
                        value={mobileSettings.layout}
                        onChange={(e) =>
                          onUpdateMobileSettings({
                            ...mobileSettings,
                            layout: e.target.value as MobileControlsLayout,
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-[#17211a] px-3 py-2 text-white"
                      >
                        <option value="standard">Padrão (Joystick Esq / Botões Dir)</option>
                        <option value="left_handed">Canhoto (Botões Esq / Joystick Dir)</option>
                        <option value="compact">Compacto (Telas Menores)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded border border-slate-800 bg-[#141c16] p-2.5">
                      <div className="flex justify-between mb-1 font-bold">
                        <span>Tamanho dos Botões</span>
                        <span className="tabular-nums text-red-400">{Math.round(mobileSettings.buttonScale * 100)}%</span>
                      </div>
                      <input
                        aria-label="Tamanho dos Botões"
                        type="range"
                        min={0.75}
                        max={1.4}
                        step={0.05}
                        value={mobileSettings.buttonScale}
                        onChange={(e) =>
                          onUpdateMobileSettings({ ...mobileSettings, buttonScale: Number(e.target.value) })
                        }
                        className="w-full accent-red-500"
                      />
                    </div>

                    <div className="rounded border border-slate-800 bg-[#141c16] p-2.5">
                      <div className="flex justify-between mb-1 font-bold">
                        <span>Transparência</span>
                        <span className="tabular-nums text-red-400">{Math.round(mobileSettings.opacity * 100)}%</span>
                      </div>
                      <input
                        aria-label="Transparência dos Controles"
                        type="range"
                        min={0.35}
                        max={0.95}
                        step={0.05}
                        value={mobileSettings.opacity}
                        onChange={(e) =>
                          onUpdateMobileSettings({ ...mobileSettings, opacity: Number(e.target.value) })
                        }
                        className="w-full accent-red-500"
                      />
                    </div>

                    <div className="rounded border border-slate-800 bg-[#141c16] p-2.5">
                      <div className="flex justify-between mb-1 font-bold">
                        <span>Sensibilidade Câmera</span>
                        <span className="tabular-nums text-red-400">{mobileSettings.cameraSensitivity.toFixed(2)}x</span>
                      </div>
                      <input
                        aria-label="Sensibilidade da Câmera"
                        type="range"
                        min={0.4}
                        max={2.2}
                        step={0.05}
                        value={mobileSettings.cameraSensitivity}
                        onChange={(e) =>
                          onUpdateMobileSettings({
                            ...mobileSettings,
                            cameraSensitivity: Number(e.target.value),
                          })
                        }
                        className="w-full accent-red-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex items-center gap-2 rounded border border-slate-800 bg-[#141c16] p-2.5">
                      <input
                        type="checkbox"
                        checked={mobileSettings.vibration}
                        onChange={(e) =>
                          onUpdateMobileSettings({ ...mobileSettings, vibration: e.target.checked })
                        }
                      />
                      Vibração Tátil ao Tocar
                    </label>
                    <label className="flex items-center gap-2 rounded border border-slate-800 bg-[#141c16] p-2.5">
                      <input
                        type="checkbox"
                        checked={mobileSettings.autoLandscapeFullscreen}
                        onChange={(e) =>
                          onUpdateMobileSettings({
                            ...mobileSettings,
                            autoLandscapeFullscreen: e.target.checked,
                          })
                        }
                      />
                      Horizontal & Tela Cheia ao Iniciar
                    </label>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onResetMobileSettings();
                        setStatusMsg('Configurações MOBILE restauradas para o padrão!');
                      }}
                      className="cursor-pointer rounded border border-red-500/60 bg-red-950/60 hover:bg-red-700 px-3.5 py-2 text-xs font-bold uppercase text-white"
                    >
                      Restaurar Padrão
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
