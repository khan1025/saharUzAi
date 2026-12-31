import test from 'node:test';
import assert from 'node:assert/strict';
import { storePhotos } from '../src/utils/storePhotos';

test('suppress mismatched seed photos without hiding replacement packs or other products',()=>{
  const image='https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=800';
  const p:any={id:'prod-ich-4',image,images:[image,'/pepsi.jpg']};
  assert.deepEqual(storePhotos(p),['/pepsi.jpg']);
  assert.deepEqual(storePhotos(p,'/variant.jpg'),['/variant.jpg','/pepsi.jpg']);
  assert.deepEqual(storePhotos({...p,id:'different'}),[image,'/pepsi.jpg']);
  assert.deepEqual(storePhotos({...p,image_verification_status:'REJECTED'}),[]);
});
