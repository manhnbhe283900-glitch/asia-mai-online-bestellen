import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Camera, Image, ImagePlus, UploadCloud, Unlink, Check, Plus } from 'lucide-react'
import { Button, Dialog, SearchBox } from './ui'
import { api } from './api'

const Media = createContext()

export function MediaProvider({ config, change, children }) {
  const [images, setImages] = useState(null)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState('')
  const reload = useCallback(async () => {
    setError('')
    try {
      setImages((await api('media')).media)
    } catch (e) {
      setError(e.message)
    }
  }, [])
  useEffect(() => {
    reload()
  }, [reload])

  const index = useMemo(() => new Map(images?.map((image) => [image.url, image])), [images])
  const usage = useMemo(() => {
    const map = new Map()
    const bind = (url, target) => {
      if (url) map.set(url, [...(map.get(url) || []), target])
    }
    config.menu.forEach((c) => c.items.forEach((i) => bind(i.image, i.id + ' · ' + i.name)))
    bind(config.site.logo, 'Logo')
    config.site.banners.forEach((b, n) => bind(b.image, 'Banner ' + (n + 1)))
    return map
  }, [config])
  async function upload(files) {
    let count = 0
    setError('')
    try {
      for (const file of files) {
        setProgress('Bild ' + (count + 1) + ' von ' + files.length + ' …')
        if (file.size > 20 * 1024 * 1024) throw new Error(file.name + ' ist größer als 20 MB.')
        const form = new FormData()
        form.append('image', file)
        const added = await api('media', form)
        setImages((prev) => [added, ...(prev || []).filter((i) => i.url !== added.url)])
        count++
      }
    } catch (e) {
      setError(count + ' von ' + files.length + ' hochgeladen. ' + e.message)
    } finally {
      setProgress('')
    }
  }
  return (
    <Media.Provider value={{ images, index, config, change, usage, error, reload, upload, progress }}>
      {children}
    </Media.Provider>
  )
}

export function Thumbnail({ url }) {
  const { index } = useContext(Media)
  return url ? (
    <img className="aThumb" alt="" src={index.get(url)?.thumb || url} loading="lazy" />
  ) : (
    <span className="aThumb">
      <Image size={20} />
    </span>
  )
}

function Picker({ onSelect }) {
  const { images, usage, error, upload, progress, reload } = useContext(Media)
  const [query, setQuery] = useState('')
  const [unused, setUnused] = useState(false)
  const input = useRef(null)
  const unassigned = images?.filter((i) => !usage.has(i.url)) || []
  const shown = (unused ? unassigned : images || []).filter((i) =>
    i.name.toLowerCase().includes(query.trim().toLowerCase()),
  )
  return (
    <>
      <div className="aBetween">
        <SearchBox value={query} set={setQuery} placeholder="Dateiname suchen" />
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          ref={input}
          hidden
          onChange={(e) => {
            if (e.target.files.length) {
              setQuery('')
              setUnused(false)
              upload([...e.target.files])
              e.target.value = ''
            }
          }}
        />
        <Button
          icon={UploadCloud}
          disabled={!!progress}
          onClick={() => input.current.click()}
          tone="primary"
        >
          {progress || 'Bilder hochladen'}
        </Button>
      </div>
      <div className="aTabs">
        <button type="button" aria-pressed={!unused} onClick={() => setUnused(false)}>
          Alle Bilder <b>{images?.length ?? 0}</b>
        </button>
        <button type="button" aria-pressed={unused} onClick={() => setUnused(true)}>
          Ohne Zuordnung <b>{unassigned.length}</b>
        </button>
      </div>
      <p className="aHint">
        JPG, PNG oder WebP bis 20 MB pro Datei. Neue Bilder bleiben in der Mediathek, bis Sie sie selbst
        zuordnen.
      </p>
      {error && (
        <div role="alert" className="aWarning">
          {error} <Button onClick={reload}>Neu laden</Button>
        </div>
      )}
      {!shown.length && !error && (
        <div className="aEmpty">
          <ImagePlus size={32} />
          <h3>
            {!images
              ? 'Bilder werden geladen …'
              : !images.length
                ? 'Noch keine Bilder'
                : 'Keine passenden Bilder'}
          </h3>
        </div>
      )}
      <div className="aGallery">
        {shown.map((image) => {
          const assigned = usage.get(image.url)
          return (
            <button type="button" key={image.url} onClick={() => onSelect(image)}>
              <img src={image.thumb || image.url} alt="" loading="lazy" />
              <strong title={image.name}>{image.name}</strong>
              <span>{assigned ? assigned.join(', ') : 'Nicht zugeordnet'}</span>
            </button>
          )
        })}
      </div>
    </>
  )
}

function PhotoDetail({ image, children }) {
  const { usage } = useContext(Media)
  return (
    <>
      <img alt={image.name} className="aFullPhoto" src={image.url} />
      <div>
        <h3>{image.name}</h3>
        <p className="aHint">WebP · {Math.ceil(image.bytes / 1024)} KB</p>
        <p className="aHint">
          {usage.has(image.url)
            ? 'Verwendet für ' + usage.get(image.url).join(', ')
            : 'Noch nicht zugeordnet'}
        </p>
      </div>
      {children}
    </>
  )
}

export function ImageChoice({ value, label = 'Artikelbild', set, required }) {
  const [opened, open] = useState(false)
  const [selected, select] = useState(null)
  const close = () => {
    open(false)
    select(null)
  }
  return (
    <>
      <div className="aPhotoChoice">
        <Thumbnail url={value} />
        <div>
          <strong>{label}</strong>
          <div className="aInline">
            <Button icon={Camera} onClick={() => open(true)}>
              {value ? 'Bild ändern' : 'Bild wählen'}
            </Button>
            {value && !required && (
              <Button tone="quiet danger" icon={Unlink} onClick={() => set(null)}>
                Entfernen
              </Button>
            )}
          </div>
        </div>
      </div>
      {opened && (
        <Dialog
          title={selected ? 'Bild prüfen' : 'Mediathek'}
          onClose={close}
          wide={!selected}
          actions={
            selected && (
              <>
                <Button onClick={() => select(null)}>Zurück</Button>
                <Button
                  icon={Check}
                  tone="primary"
                  onClick={() => {
                    set(selected.url)
                    close()
                  }}
                >
                  Dieses Bild verwenden
                </Button>
              </>
            )
          }
        >
          {selected ? <PhotoDetail image={selected} /> : <Picker onSelect={select} />}
        </Dialog>
      )}
    </>
  )
}

export function Library() {
  const { config, change } = useContext(Media)
  const [selected, select] = useState(null)
  const [code, setCode] = useState('')
  const item = config.menu.flatMap((c) => c.items).find((i) => i.id === code)
  function close() {
    select(null)
    setCode('')
  }
  function assign() {
    if (!item) return
    change((d) => {
      d.menu.flatMap((c) => c.items).find((i) => i.id === code).image = selected.url
    })
    close()
  }
  return (
    <div className="aPanel aStack">
      <Picker onSelect={select} />
      {selected && (
        <Dialog
          title="Artikel zuordnen"
          onClose={close}
          onSubmit={assign}
          actions={
            <>
              <Button onClick={close}>Abbrechen</Button>
              <Button
                icon={Plus}
                tone="primary"
                type="submit"
                disabled={!item || item.image === selected.url}
              >
                {item?.image ? 'Artikelbild ersetzen' : 'Bild zuordnen'}
              </Button>
            </>
          }
        >
          <PhotoDetail image={selected} />
          <label className="aLabel">
            Artikel auswählen
            <select value={code} required onChange={(e) => setCode(e.target.value)}>
              <option value="">Bitte auswählen …</option>
              {config.menu.map((c) => (
                <optgroup key={c.id} label={c.name}>
                  {c.items.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.id} · {i.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          {item?.image && (
            <div className="aInline">
              <Thumbnail url={item.image} />
              {item.image === selected.url ? 'Bereits zugeordnet' : 'Dieses Bild wird ersetzt.'}
            </div>
          )}
        </Dialog>
      )}
    </div>
  )
}
