import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import AiTravelEditor from './editor/AiTravelEditor'

export default function AiEditorPage() {
  const [searchParams] = useSearchParams()
  const initialTravelId = searchParams.get('travel')
  const [travelId, setTravelId] = useState<string | null>(initialTravelId)
  const [refreshKey, setRefreshKey] = useState(0)

  const handleApplied = (savedId: string) => {
    setTravelId(savedId)
    setRefreshKey(k => k + 1)
  }

  return (
    <div style={{ padding: '1.5rem', overflowY: 'auto', flex: 1, minHeight: 0 }}>
      <AiTravelEditor
        key={refreshKey}
        travelId={travelId}
        isEditing={!!travelId}
        onApplied={handleApplied}
      />
    </div>
  )
}
