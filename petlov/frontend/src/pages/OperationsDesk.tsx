import {AdminPayments} from './AdminPayments';
import {AdminSupport} from './AdminSupport';
import {AdminCollections} from './AdminCollections';
import {useLocation} from 'react-router-dom';
export function OperationsDesk(){
 const {hash}=useLocation();
 return <>{hash==='#payments'&&<AdminPayments/>}{hash==='#support'&&<AdminSupport/>}{hash==='#collections'&&<AdminCollections/>}</>;
}
