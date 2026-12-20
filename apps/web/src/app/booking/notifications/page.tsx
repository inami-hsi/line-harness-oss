'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Header from '@/components/layout/header'
import {
  bookingApi,
  type BookingNotificationTemplateKind,
  type BookingNotificationTemplates,
} from '@/lib/api'
import { useAccount } from '@/contexts/account-context'
import { Banner } from '@cloudflare/kumo/components/banner'
import { Button } from '@cloudflare/kumo/components/button'
import { Empty } from '@cloudflare/kumo/components/empty'
import { InputArea } from '@cloudflare/kumo/components/input'
import { LayerCard } from '@cloudflare/kumo/components/layer-card'
import { Loader } from '@cloudflare/kumo/components/loader'

const TEMPLATE_FIELDS: Array<{
  kind: BookingNotificationTemplateKind
  label: string
  description: string
}> = [
  { kind: 'requested', label: '予約受付', description: '予約リクエストを受け付けた直後' },
  { kind: 'approved', label: '予約確定', description: '管理者が予約を承認したとき' },
  { kind: 'rescheduled', label: '日時変更', description: '管理者が予約日時を変更したとき' },
  { kind: 'cancelled', label: 'キャンセル', description: '管理者が予約をキャンセルしたとき' },
  { kind: 'day_before', label: '前日リマインド', description: '予約日の前日に送信' },
  { kind: 'hours_before', label: '当日リマインド', description: '予約時刻の設定時間前に送信' },
]

const PREVIEW_VALUES: Record<string, string> = {
  '{予約日時}': '2026-11-20 14:00',
  '{メニュー名}': '個別相談',
  '{担当者名}': '担当スタッフ',
  '{予約者名}': '山田 太郎',
  '{通知時間}': '2',
}

function preview(template: string): string {
  return Object.entries(PREVIEW_VALUES).reduce(
    (text, [variable, value]) => text.split(variable).join(value),
    template,
  )
}

export default function BookingNotificationTemplatesPage() {
  const { selectedAccountId } = useAccount()
  const [templates, setTemplates] = useState<BookingNotificationTemplates | null>(null)
  const [defaults, setDefaults] = useState<BookingNotificationTemplates | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!selectedAccountId) {
      setTemplates(null)
      setDefaults(null)
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    setSuccess(null)
    try {
      const response = await bookingApi.getNotificationTemplates(selectedAccountId)
      setTemplates(response.templates)
      setDefaults(response.templates)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setTemplates(null)
    } finally {
      setLoading(false)
    }
  }, [selectedAccountId])

  useEffect(() => {
    void load()
  }, [load])

  const changed = useMemo(
    () => templates !== null && defaults !== null && JSON.stringify(templates) !== JSON.stringify(defaults),
    [templates, defaults],
  )

  async function save(nextTemplates = templates) {
    if (!selectedAccountId || !nextTemplates) return
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      const response = await bookingApi.putNotificationTemplates(selectedAccountId, nextTemplates)
      setTemplates(response.templates)
      setDefaults(response.templates)
      setSuccess('通知テンプレートを保存しました。')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  async function restoreDefaults() {
    if (!selectedAccountId || !templates) return
    // APIは標準文面と保存済み文面をマージして返すため、各欄を空にして標準へ戻す。
    const cleared = Object.fromEntries(
      TEMPLATE_FIELDS.map(({ kind }) => [kind, '']),
    ) as BookingNotificationTemplates
    await save(cleared)
  }

  return (
    <div>
      <Header
        title="予約通知テンプレート"
        description="予約に関するLINE通知の文面をアカウントごとに編集します"
        action={
          <div className="flex gap-2">
            <Button type="button" variant="secondary" disabled={!templates || saving} onClick={() => void restoreDefaults()}>
              初期文面へ戻す
            </Button>
            <Button type="button" variant="primary" loading={saving} disabled={!templates || !changed || saving} onClick={() => void save()}>
              保存
            </Button>
          </div>
        }
      />

      {error && <Banner className="mb-4" variant="error" title="操作を完了できませんでした" description={error} />}
      {success && <Banner className="mb-4" variant="default" title="完了しました" description={success} />}

      {!selectedAccountId ? (
        <Empty title="アカウントが未選択です" description="サイドバーで操作するアカウントを選択してください。" />
      ) : loading ? (
        <LayerCard className="p-12"><Loader className="mx-auto" /></LayerCard>
      ) : templates ? (
        <div className="space-y-4">
          <LayerCard className="p-5">
            <h2 className="font-semibold text-gray-900">利用できる差し込み項目</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {Object.keys(PREVIEW_VALUES).map((variable) => (
                <code key={variable} className="rounded-md bg-gray-100 px-2 py-1 text-xs text-gray-700">{variable}</code>
              ))}
            </div>
            <p className="mt-2 text-xs text-gray-500">通知時に実際の予約情報へ自動で置き換わります。</p>
          </LayerCard>

          {TEMPLATE_FIELDS.map((field) => (
            <LayerCard key={field.kind} className="overflow-hidden">
              <div className="border-b border-gray-200 bg-gray-50 px-5 py-4">
                <h2 className="font-semibold text-gray-900">{field.label}</h2>
                <p className="mt-1 text-sm text-gray-500">{field.description}</p>
              </div>
              <div className="grid gap-5 p-5 lg:grid-cols-2">
                <div>
                  <InputArea
                    label="送信文面"
                    value={templates[field.kind]}
                    onValueChange={(value) => setTemplates((current) => current ? { ...current, [field.kind]: value } : current)}
                    minRows={7}
                    maxLength={2000}
                  />
                  <p className="mt-1 text-right text-xs text-gray-400">{templates[field.kind].length} / 2,000</p>
                </div>
                <div>
                  <p className="mb-2 text-sm font-medium text-gray-700">プレビュー</p>
                  <div className="min-h-40 whitespace-pre-wrap rounded-xl bg-slate-900 p-4 text-sm leading-6 text-white">
                    {preview(templates[field.kind]) || '標準文面が使用されます。'}
                  </div>
                </div>
              </div>
            </LayerCard>
          ))}
        </div>
      ) : null}
    </div>
  )
}
