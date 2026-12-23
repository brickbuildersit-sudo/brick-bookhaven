import {test} from 'node:test';import assert from 'node:assert/strict';
import {HOUSE_WALLS,houseWall,BANNER_PATCH,BANNER_HANG} from '../../prototype/house-wall.mjs';
test('four named house themes and neutral muggle decoration',()=>{assert.equal(Object.keys(HOUSE_WALLS).length,5);assert.equal(houseWall('gryffindor-base').tile,null);assert.equal(houseWall('ravenclaw').tile,0);assert.equal(houseWall('hufflepuff').tile,1);assert.equal(houseWall('slytherin').tile,2);assert.equal(houseWall('casual').tile,3);assert.equal(houseWall('unsupported').id,'casual');});
test('wall patch covers old cloth, replacement fits original localized region',()=>{const p=BANNER_PATCH,b=BANNER_HANG;assert(b.x>p.x+p.feather);assert(b.x+b.w<p.x+p.w-p.feather);assert(b.y+b.h<p.h-p.feather);assert(p.x+p.w<740);});
