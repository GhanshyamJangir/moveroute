import test from 'node:test';
import assert from 'node:assert/strict';
import {pickupWaitPaise,totalRidePaise,rideCollectionPaise,rideFullyPaid,captainTripEarningsPaise} from '../public/lib/ride-trip-fare.js';

test('Free pickup time and complete paid minutes are computed in paise',()=>{
  const arrived='2026-12-19T05:00:00Z',start=Date.parse(arrived);
  assert.equal(pickupWaitPaise('bike',arrived,start+180000),0);
  assert.equal(pickupWaitPaise('bike',arrived,start+239999),0);
  assert.equal(pickupWaitPaise('bike',arrived,start+240000),150);
  assert.equal(pickupWaitPaise('auto',arrived,start+240000),300);
  assert.equal(pickupWaitPaise('cab',arrived,start+300000),600);
  assert.equal(pickupWaitPaise('bike',null,start),0);
});
test('Prepaid offer displays net earnings and only the difference is due after a change',()=>{
  const ride={fare:30,commission:6,payment_method:'razorpay',payment_status:'collected'};
  assert.equal(captainTripEarningsPaise(ride),2400);
  assert.equal(rideCollectionPaise(ride),0);
  const revised={...ride,revised_fare:40,wait_fee_paise:150};
  assert.equal(totalRidePaise(revised),4150);
  assert.equal(rideCollectionPaise(revised),1150);
  assert.equal(captainTripEarningsPaise(revised),3550);
  assert.equal(rideFullyPaid(revised),false);
  assert.equal(rideFullyPaid({...revised,adjustment_paid_at:'2026-12-19T05:30:00Z'}),true);
});
