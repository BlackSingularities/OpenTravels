import { useState } from 'react'
import { transportTypeIcon, transportTypeLabel } from '../../config/constants'
import FlightsTab from './transport/FlightsTab'
import CarTripsTab from './transport/CarTripsTab'
import OtherTransportTab, { OTHER_TYPES } from './transport/OtherTransportTab'

interface StepTransportProps {
  travelId: string
}

export default function StepTransport({ travelId }: StepTransportProps) {
  const [activeTab, setActiveTab] = useState<string>('flights')

  return (
    <div>
      <div className="editor-step-header">
        <h2>Transport</h2>
        <p>Loty, przejazdy samochodem i pozostałe środki transportu</p>
      </div>

      <div className="tabs">
        <button className={`tab-btn${activeTab === 'flights' ? ' active' : ''}`} type="button" onClick={() => setActiveTab('flights')}>
          ✈️ Loty
        </button>
        <button className={`tab-btn${activeTab === 'cars' ? ' active' : ''}`} type="button" onClick={() => setActiveTab('cars')}>
          🚗 Przejazdy samochodem
        </button>
        {OTHER_TYPES.map(type => (
          <button
            key={type}
            className={`tab-btn${activeTab === `other:${type}` ? ' active' : ''}`}
            type="button"
            onClick={() => setActiveTab(`other:${type}`)}
          >
            {transportTypeIcon(type)} {transportTypeLabel(type)}
          </button>
        ))}
      </div>

      {activeTab === 'flights' && <FlightsTab travelId={travelId} />}
      {activeTab === 'cars' && <CarTripsTab travelId={travelId} />}
      {activeTab.startsWith('other:') && (
        <OtherTransportTab travelId={travelId} typeFilter={activeTab.slice('other:'.length)} />
      )}
    </div>
  )
}
