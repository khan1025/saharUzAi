import React, { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, X, ImageOff } from 'lucide-react';
import { StoreImage } from '../common/StoreImage';

type Props = { photos: string[]; title: string; uz: boolean; discount: number | null; unavailable?: string };

export function ProductGallery({photos: sources,title,uz,discount,unavailable}: Props) {
  const [position,setPosition] = useState(0);
  const zoom = useRef<HTMLDialogElement>(null);
  const touch = useRef<{x:number;y:number} | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  const photos = sources.filter(src => !failed.includes(src));
  const count = photos.length;
  const index = position < count ? position : 0;
  const change = (by:number) => { if(count > 1) setPosition((index+by+count)%count); };
  const interactions = {
    onTouchStart(e:React.TouchEvent) {
      const p=e.touches[0];
      touch.current=e.touches.length===1 ? {x:p.clientX,y:p.clientY} : null;
    },
    onTouchEnd(e:React.TouchEvent) {
      const start=touch.current;
      touch.current=null;
      if(!start || !e.changedTouches.length) return;
      const dx=e.changedTouches[0].clientX-start.x;
      const dy=e.changedTouches[0].clientY-start.y;
      if(Math.abs(dx)>42 && Math.abs(dx)>Math.abs(dy)*1.5) change(dx<0?1:-1);
    },
    onTouchCancel(){touch.current=null;},
    onKeyDown(e:React.KeyboardEvent){
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        e.preventDefault(); e.stopPropagation(); change(e.key==='ArrowRight'?1:-1);
      }
    }
  };
  const arrows = count>1 && <>
    {[-1,1].map(by=><button type="button" key={by}
      className={`absolute top-1/2 -translate-y-1/2 grid place-items-center size-11 rounded-full bg-white/95 text-stone-800 shadow-sm ${by<0?'left-2':'right-2'}`}
      aria-label={by<0?(uz?'Oldingi rasm':'Предыдущее фото'):(uz?'Keyingi rasm':'Следующее фото')}
      onClick={()=>change(by)}>{by<0?<ChevronLeft size={18}/>:<ChevronRight size={18}/>}</button>)}
    <span aria-live="polite" className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-stone-900/80 rounded-full text-white text-xs px-3 py-1">{index+1} / {count}</span>
  </>;
  return <>
    <div {...interactions} className={`sahar-gallery relative rounded-3xl overflow-hidden ${count ? 'h-[min(35dvh,320px)]' : 'h-36'}`}>
      {count ? <img key={photos[index]} src={photos[index]} alt={title} referrerPolicy="no-referrer"
        onError={() => {
          if (count === 1) zoom.current?.close();
          setFailed(previous => [...previous, photos[index]]);
        }} className="w-full h-full object-contain p-5" /> :
        <div className="h-full flex flex-col items-center justify-center gap-3 text-stone-500">
          <ImageOff size={32} strokeWidth={1.35}/>
          <span className="text-xs">{uz ? 'Rasm mavjud emas' : 'Фото недоступно'}</span>
        </div>}
      {!!discount && !unavailable && <span className="sahar-sale">−{discount}%</span>}
      {unavailable && <span className="absolute top-3 left-3 max-w-[70%] rounded-xl px-3 py-2 bg-stone-900/85 text-xs text-white">{unavailable}</span>}
      {count>0 && <button type="button" aria-label={uz?'Rasmni kattalashtirish':'Увеличить фото'}
        onClick={()=>zoom.current?.showModal()} className="absolute right-2 top-2 size-11 grid place-items-center rounded-full text-stone-800 bg-white shadow-sm"><Maximize2 size={17}/></button>}
      {arrows}
    </div>
    <dialog ref={zoom} onCancel={e=>e.stopPropagation()} aria-label={title} className="sahar-zoom" onClick={e=>{if(e.target===zoom.current) zoom.current.close()}}>
      <div {...interactions} className="relative sahar-gallery">
        <StoreImage key={photos[index]} src={photos[index]} alt={title} loading="lazy" referrerPolicy="no-referrer" className="h-[82dvh] w-full object-contain" />
        <button type="button" className="absolute right-3 top-3 size-11 grid place-items-center rounded-full bg-white shadow text-stone-800"
          aria-label={uz?'Yopish':'Закрыть'} onClick={()=>zoom.current?.close()}><X size={20}/></button>
        {arrows}
      </div>
    </dialog>
  </>;
}
