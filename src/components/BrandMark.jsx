import PropTypes from 'prop-types';
import { cn } from '../utils/cn';
import { BRAND } from '../brand';

/** Shop logo if set, otherwise the first letter of the name on a coloured tile. */
export const BrandMark = ({ logo, name, className }) => {
    if (logo) return <img src={logo} alt="" className={cn('object-cover', className)} />;
    const initial = (name || BRAND.productName).trim().charAt(0).toUpperCase() || 'R';
    return (
        <div className={cn('bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white font-bold', className)} aria-hidden="true">
            {initial}
        </div>
    );
};

BrandMark.propTypes = { logo: PropTypes.string, name: PropTypes.string, className: PropTypes.string };
export default BrandMark;
