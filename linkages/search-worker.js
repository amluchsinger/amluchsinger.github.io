import {testTarget} from './search.js';
self.onmessage = ({data}) => {
  try {self.postMessage(testTarget(data.model,data.target));}
  catch (e) {self.postMessage({status:'inconclusive',message:e.message});}
};
