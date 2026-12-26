import { ApiClient } from '../core/api.js';

let account;
function update(request) {
    account = undefined;
    return request;
}

export const AuthService = {
    me() {
        account ??= ApiClient.get('/auth/me').catch(error => {
            account = undefined;
            throw error;
        });
        return account;
    },
    login: (email, password) => update(ApiClient.post('/auth/login', {email, password})),
    logout: () => update(ApiClient.post('/auth/logout')),
    register: data => ApiClient.post('/auth/register', data),
    sendLink: data => ApiClient.post('/auth/send-link', data),
    resetPassword: data => ApiClient.post('/auth/reset-password', data),
    changePassword: data => update(ApiClient.post('/auth/change-password', data)),
    updateProfile: data => update(ApiClient.patch('/profile', data))
};
