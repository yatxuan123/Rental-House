import type { FormEvent } from 'react'
import type { CheckStatus, ContactStatus, Listing, RentalData, TriState } from '../types'
import { CONTACT_LABELS } from '../types'
import { Modal } from './Modal'

interface ListingFormProps {
  listing: Listing
  data: RentalData
  onSave: (listing: Listing) => void
  onCancel: () => void
}

function readString(form: FormData, key: string): string {
  const value = form.get(key)
  return typeof value === 'string' ? value.trim() : ''
}

function readNumber(form: FormData, key: string): number | null {
  const raw = readString(form, key)
  if (!raw) return null
  const parsed = Number(raw)
  return Number.isFinite(parsed) ? parsed : null
}

export function ListingForm({ listing, data, onSave, onCancel }: ListingFormProps) {
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const elevatorRaw = readString(form, 'hasElevator')
    const next: Listing = {
      ...listing,
      title: readString(form, 'title') || listing.title,
      community: readString(form, 'community'),
      district: readString(form, 'district'),
      area: readString(form, 'area'),
      rent: readNumber(form, 'rent') ?? listing.rent,
      layout: readString(form, 'layout'),
      sizeSqm: readNumber(form, 'sizeSqm'),
      floor: readString(form, 'floor'),
      totalFloors: readNumber(form, 'totalFloors'),
      hasElevator: elevatorRaw === 'true' ? true : elevatorRaw === 'false' ? false : null,
      facing: readString(form, 'facing'),
      gas: readString(form, 'gas') as TriState,
      toilet: readString(form, 'toilet') as TriState,
      balcony: readString(form, 'balcony') as TriState,
      location: {
        address: readString(form, 'address'),
        nearestStation: readString(form, 'nearestStation'),
        metroLines: readString(form, 'metroLines')
          .split(/[,，/]/)
          .map((line) => line.trim())
          .filter(Boolean),
        walkToStationMeters: readNumber(form, 'walkToStationMeters'),
        transfer: readString(form, 'transfer'),
        stationsToFubao: readNumber(form, 'stationsToFubao'),
        commuteEstimateMinutes: readNumber(form, 'commuteEstimateMinutes'),
        commuteVerified: form.get('commuteVerified') === 'on',
      },
      source: {
        platform: readString(form, 'platform'),
        url: readString(form, 'url'),
      },
      checks: data.requirements.map((req) => ({
        requirementId: req.id,
        status: (readString(form, `check:${req.id}`) || 'unknown') as CheckStatus,
      })),
      contactStatus: readString(form, 'contactStatus') as ContactStatus,
      note: readString(form, 'note'),
      updatedAt: new Date().toISOString().slice(0, 10),
    }
    onSave(next)
  }

  return (
    <Modal title={listing.title ? `编辑：${listing.community || listing.title}` : '新增房源'} onClose={onCancel} wide>
      <form className="form" onSubmit={handleSubmit} id="listing-form">
        <fieldset>
          <legend>基本信息</legend>
          <label className="field span-2">
            <span>标题</span>
            <input name="title" defaultValue={listing.title} placeholder="如：示例花园 2室1厅" required />
          </label>
          <label className="field">
            <span>小区</span>
            <input name="community" defaultValue={listing.community} />
          </label>
          <label className="field">
            <span>区</span>
            <input name="district" defaultValue={listing.district} />
          </label>
          <label className="field">
            <span>片区</span>
            <input name="area" defaultValue={listing.area} placeholder="如：某某片区" />
          </label>
          <label className="field">
            <span>户型</span>
            <input name="layout" defaultValue={listing.layout} placeholder="2室1厅1卫" />
          </label>
          <label className="field">
            <span>月租（元）</span>
            <input name="rent" type="number" min="0" defaultValue={listing.rent} required />
          </label>
          <label className="field">
            <span>面积（㎡）</span>
            <input name="sizeSqm" type="number" min="0" step="0.1" defaultValue={listing.sizeSqm ?? ''} />
          </label>
          <label className="field">
            <span>楼层</span>
            <input name="floor" defaultValue={listing.floor} placeholder="中层 / 2楼" />
          </label>
          <label className="field">
            <span>总层数</span>
            <input name="totalFloors" type="number" min="1" defaultValue={listing.totalFloors ?? ''} />
          </label>
          <label className="field">
            <span>电梯</span>
            <select
              name="hasElevator"
              defaultValue={listing.hasElevator === null ? '' : String(listing.hasElevator)}
            >
              <option value="">待确认</option>
              <option value="true">有电梯</option>
              <option value="false">无电梯</option>
            </select>
          </label>
          <label className="field">
            <span>朝向</span>
            <input name="facing" defaultValue={listing.facing} placeholder="南 / 南北" />
          </label>
        </fieldset>

        <fieldset>
          <legend>设施三态</legend>
          {(
            [
              ['gas', '燃气（明火）', listing.gas],
              ['toilet', '蹲厕', listing.toilet],
              ['balcony', '阳台', listing.balcony],
            ] as const
          ).map(([key, label, value]) => (
            <label className="field" key={key}>
              <span>{label}</span>
              <select name={key} defaultValue={value}>
                <option value="yes">有 / 符合</option>
                <option value="no">无 / 不符合</option>
                <option value="undetermined">待确认</option>
              </select>
            </label>
          ))}
        </fieldset>

        <fieldset>
          <legend>位置与通勤</legend>
          <label className="field span-2">
            <span>地址</span>
            <input name="address" defaultValue={listing.location.address} />
          </label>
          <label className="field">
            <span>最近地铁站</span>
            <input name="nearestStation" defaultValue={listing.location.nearestStation} />
          </label>
          <label className="field">
            <span>线路（逗号分隔）</span>
            <input name="metroLines" defaultValue={listing.location.metroLines.join(', ')} />
          </label>
          <label className="field">
            <span>步行距离（米）</span>
            <input
              name="walkToStationMeters"
              type="number"
              min="0"
              defaultValue={listing.location.walkToStationMeters ?? ''}
            />
          </label>
          <label className="field">
            <span>换乘方式</span>
            <input name="transfer" defaultValue={listing.location.transfer} placeholder="3 号线直达" />
          </label>
          <label className="field">
            <span>到福保站数</span>
            <input
              name="stationsToFubao"
              type="number"
              min="0"
              defaultValue={listing.location.stationsToFubao ?? ''}
            />
          </label>
          <label className="field">
            <span>门到门（分钟）</span>
            <input
              name="commuteEstimateMinutes"
              type="number"
              min="0"
              defaultValue={listing.location.commuteEstimateMinutes ?? ''}
            />
          </label>
          <label className="field checkbox-field">
            <input
              name="commuteVerified"
              type="checkbox"
              defaultChecked={listing.location.commuteVerified}
            />
            <span>通勤已实测</span>
          </label>
        </fieldset>

        <fieldset>
          <legend>来源</legend>
          <label className="field">
            <span>平台</span>
            <input name="platform" defaultValue={listing.source.platform} />
          </label>
          <label className="field span-2">
            <span>房源链接</span>
            <input name="url" type="url" defaultValue={listing.source.url} placeholder="https://" />
          </label>
        </fieldset>

        <fieldset>
          <legend>条件核对</legend>
          <div className="check-form-grid">
            {data.requirements.map((req) => (
              <label className="field compact" key={req.id}>
                <span>
                  <b className={`pri pri-${req.priority}`}>{req.priority}</b> {req.name}
                </span>
                <select
                  name={`check:${req.id}`}
                  defaultValue={listing.checks.find((c) => c.requirementId === req.id)?.status ?? 'unknown'}
                >
                  <option value="match">符合</option>
                  <option value="mismatch">不符合</option>
                  <option value="unknown">待确认</option>
                </select>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>备注与状态</legend>
          <label className="field">
            <span>联系状态</span>
            <select name="contactStatus" defaultValue={listing.contactStatus}>
              {(Object.keys(CONTACT_LABELS) as ContactStatus[]).map((status) => (
                <option key={status} value={status}>
                  {CONTACT_LABELS[status]}
                </option>
              ))}
            </select>
          </label>
          <label className="field span-2">
            <span>备注</span>
            <textarea name="note" rows={3} defaultValue={listing.note} />
          </label>
        </fieldset>

        <div className="form-actions">
          <button type="button" className="button ghost" onClick={onCancel}>
            取消
          </button>
          <button type="submit" className="button primary">
            保存到列表
          </button>
        </div>
      </form>
    </Modal>
  )
}
